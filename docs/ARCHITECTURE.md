# Architecture plan

Status: architecture baseline with local implementation. Updated 3 November 2026. Actual code and unresolved contracts are tracked in [IMPLEMENTATION.md](IMPLEMENTATION.md).

## Scope and technical baseline

This new project will reconstruct the AAC experience as a React and TypeScript client SPA, with PWA/offline qualification added deliberately. Vite is the proposed build tool. The selected server baseline is Node.js 26 LTS / TypeScript / Fastify 5, PostgreSQL 18 and Keycloak passkeys/OIDC in Docker. Security design S01, backend/container foundation B01 and identity B02 now precede React M02. Exact maintained patches/digests and compatibility checks belong to those authorized implementation milestones. The observed local Node 24.18.1 is only the setup-check runtime; it was not upgraded or qualified for production.

The client-first choice supports a communication workspace whose essential interactions use local vocabulary and media. It also means this project owns routing, persistence and deployment decisions explicitly. React documents Vite as a build-tool option and describes the additional responsibilities of building without an application framework. [React guidance](https://react.dev/learn/build-a-react-app-from-scratch)

The working root is `/Users/pushparaj/projects/avaz-react`. The evidence workspace is the sibling `/Users/pushparaj/projects/avaz_decompiled`; `/Users/pushparaj/projects/avaz_rebuild` is an existing sibling and remains outside this project's ownership. No source, decoded backup or existing application is to be moved or overwritten.

## Evidence and architectural boundaries

Use the [populated model findings](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/populated-model-findings.md), [aggregate audit](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/populated-model-audit.json) and [AOT mapping supplement](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/aot-mapping-findings.md) as the evidence baseline. The supplied Java largely exposes a Flutter host and adapters; subsequent database and compiled-Dart analysis supplies stronger evidence for selected models and flows.

Every behavior must retain its evidence classification: observed on the tablet, observed in data, recovered from compiled control flow, or proposed. One backup's counts and shapes are fixture expectations, not universal constraints. Full original Dart source, complete language resources and complete timing behavior remain unavailable.

The architecture separates four responsibilities:

- Pure domain rules describe vocabulary identity, geometry, composition, actions and policies.
- Application controllers coordinate commands, repository transactions and asynchronous effects.
- Adapters handle imported formats, IndexedDB, workers, browser speech, media and the selected Node BFF/API and external providers.
- React features render state and translate accessible input into domain commands.

Components must not issue SQL, interpret Z-prefixed fields, guess media filenames or embed platform-provider calls. Domain rules must remain testable without React or browser globals.

## Data model and import boundary — M03

Keep reusable picture/lexical records separate from layout-specific placements. A placement owns its logical group, parent, preset, coordinates, spans, label, palette, action, optional folder pointer and source properties. Source IDs are namespaced by import, profile and vocabulary/language; preserve application `ZID` independently of SQLite `Z_PK`.

The audited snapshot has 62,504 placements, 4,502 pictures and 12 artificial roots. All 62,492 nonroot picture references resolve through `ZPICTURE.ZID`. Its configured Home is a folder beneath an artificial root. `ZLEVEL_ID` groups corresponding variants across presets; 168 groups have differing picture IDs. Consequently, neither hierarchy depth nor shared lexical identity can replace this field.

Preserve raw fields alongside normalized values. `ZEXTRA_PROPS` contains a JSON array of maps, merged in encounter order with later duplicate keys winning. Empty/null values and unknown keys remain distinguishable. Source color values are semantic palette keys. Per-placement labels matter: 3,900 differ from their picture labels.

An import worker will parse, fingerprint, validate and stage records before activation. Initial interoperability can consume the authorized decoded export; SQLite/archive parsing stays behind a replaceable port. Do not copy the legacy archive key into a web bundle. Reject unsafe archive paths, bound decompression, validate references and provide diagnostics before an atomic commit. Cancellation or failure must preserve the previously active vocabulary.

## Persistence, media and offline operation — M03, M10, M11

IndexedDB repositories hold the local working vocabulary, settings, media metadata, owned Blobs and pending changes. PostgreSQL is the server authority for identity mappings, profile grants, cloud revisions, sessions, jobs and entitlements. Local source IDs do not confer server ownership; sync rechecks current grants before accepting mutations. Repository APIs expose profile-scoped queries and transactions rather than storage details. Schema migrations require versioned fixtures, rollback/recovery behavior and a record of imported provenance. Transient focus, playback progress and hover state do not belong in vocabulary records.

Media uses a catalog with source reference, checksum, MIME type, ownership/provenance and availability. Distinguish caption TTS, custom speech text, audio-file reference and unresolved data. A filename is not proof of a usable asset. None of the snapshot's 2,600 distinct MP3 references matches the single backup recording or nine base-APK MP3s; missing resources remain explicit dependencies. Ambiguous basename matches must not silently bind to an unrelated asset.

Stage Blobs before committing bindings, track interrupted operations and reclaim unreferenced media only after confirming no active records or recoverable revisions depend on it. A versioned service worker/cache may later serve the application shell and approved resource packs; cache updates must not become an alternate authority for editable vocabulary.

Browser storage is best-effort by default. Persistence requests, quota estimates and error handling cannot substitute for export and tested restore; browser policies and user deletion still matter. M11 must qualify offline startup, interrupted updates, storage pressure and recovery on target browsers. [MDN storage behavior](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

## Navigation and geometry — M04

Keep browser routes separate from AAC navigation. The latter records activated folder, resolved content folder, linked context, preset, viewport offset and a path stack. A linked-folder pointer changes the content source without erasing the path through which the communicator arrived. Preserve the Home → DRESS → linked COLORS → Back behavior as a named acceptance fixture.

Coordinates are zero-based content coordinates. A 40-cell viewport is five rows by eight columns, but stored content rows reach 12; a 15-cell viewport is three by five with content rows through 19. Do not reject valid scrolling content using viewport bounds. Keep layout presets, content coordinates, viewport transforms and hidden-card compaction as distinct concerns.

All 66 sampled pointers resolve within the same language/preset; linked sources have no children and targets do. Future data may differ. Validate parent corruption, guard recursive traversals and model navigation cycles deliberately. Empty override/frozen-region tables and unit spans provide no populated acceptance evidence for those features.

## Composition and speech — M05

Navigation, composition and playback are independent state owners. Composition maintains ordered token/text segments, caret, selection, revision and snapshots of label, speech text and image references. Navigation must not destroy the sentence. Playback requests carry identity, composition revision and cancellation generation so late callbacks cannot mutate a newer interaction.

A recovered ordinary tap invokes speech before enqueueing sentence addition, while grid routing follows a separate phase; these are invocation facts, not measured completion order. Category taps do not append through the audited message handler. Explicit jump handling precedes automatic Home, then folder Auto Back. The React controller should preserve these responsibilities while defining deterministic state transitions and asynchronous effects.

One speech coordinator will own queueing, interruption and provider events for TTS and recorded audio. Differentiate unavailable, playing, completed, cancelled and failed states. A missing-recording-to-TTS fallback is a proposed policy, since the audited file wrapper does not establish that behavior.

Enumerate actual device voices and react to voice-list changes. Voice identity and offline availability require target-device qualification; Android vendor adapters do not imply equivalent browser voices. `getVoices()` reports available device voices, while `localService` distinguishes local from remote synthesizers. [Voice enumeration](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices), [local-service metadata](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)

## Language, editing, settings and media actions

M06 places prediction/import computation in Web Workers with versioned messages, cancellation and stale-result rejection. Prediction requests include language, composition revision, caret and prefix. Separate candidate generation from ranking/display. Recovered prefix, phonetic and next-word queries do not establish the complete ranking algorithm; the backup's empty language tables do not supply a corpus. Morphology and locale composition require separate resources and acceptance fixtures.

M08 uses editor drafts, explicit selection state, validated transactions and undo. Copying a placement, sharing a picture and duplicating a folder are separate commands. Ordinary edit selection must not run the communication tap path. Field-specific override behavior takes precedence over an invented global merge rule.

M09 exposes typed profile/language settings and an input-access layer. Keyboard, pointer and future access methods dispatch semantic commands. Preserve source settings separately from interpreted policies; absent values and legacy fallback encodings are not proof of current defaults.

M10 isolates GIF/video/external-media behavior. Folder pointers and jump actions remain separate. The outer action string `youtube` differs from the payload's `youtubeVideo`; preserve duration strings until parsed by a qualified adapter. External media must not block basic local communication.

## Dependency direction

Arrows show planned dependencies and effect dispatch, not synchronous execution order.

```mermaid
flowchart TD
  ReactUI[React features and accessible input] --> Commands[Application commands]
  Commands --> Domain[Pure domain policies]
  Commands --> Navigation[Navigation state]
  Commands --> Composition[Composition state]
  Commands --> Speech[Playback coordinator]
  Commands --> Ports[Repository and service ports]
  Ports --> Local[IndexedDB repositories and Blob catalog]
  Ports --> Workers[Import and prediction workers]
  Workers --> Adapters[Source adapters and resource parsers]
  Speech --> Browser[Browser TTS and media adapters]
  Ports -. authenticated online operations .-> Remote[Node BFF API and cloud adapters]
  Offline[M11 shell and offline lifecycle] --> Local
```

## Planned filesystem and delivery gates

The following is the future layout inside `apps/web/`; no listed application module is created by this plan.

```text
src/
  app/                 composition root, routes, lifecycle
  domain/              vocabulary, geometry, composition, policies
  application/         commands, controllers, transaction coordination
  ports/               repository, speech, resource, account contracts
  adapters/
    import/            Avaz source formats and normalization
    storage/           IndexedDB repositories and migrations
    speech/            browser speech and media adapters
    remote/            M02 BFF/session adapters; M13 cloud/sync adapters
  workers/             import and prediction message handlers
  features/            grid, sentence, keyboard, editor, settings
  media/               catalog, reference resolution, Blob lifecycle
  offline/             M11 service-worker/update coordination
  shared/              narrowly shared presentation utilities
fixtures/synthetic/    reproducible nonpersonal edge cases
tests/                 domain, repository, import, browser acceptance
```

M03 gates storage and import contracts before M04 grid acceptance and M05 sentence/speech integration. M06 language, M08 editor, M09 access/settings and M10 media build on those boundaries. M11 qualifies backup and offline recovery across them. B01/B02 establish backend and identity first. M13 integrates synchronization, remote backup and connected-product services through those ports. Provisioned local communication remains usable under its explicit offline access policy when online identity or network is unavailable.

Acceptance requires independent evidence for pure rules, repository failures, worker cancellation, asset availability and physical-device/browser interaction. Synthetic cases must cover missing targets, duplicate identities, sparse overrides, larger spans, frozen regions, malformed properties and interrupted imports. Keep unresolved corpus/media coverage, cross-source prediction ranking, morphology variants and repeated-tap timing visible until qualified. Architectural changes should update this document and the affected milestone gate before implementation proceeds.

## Selected backend and identity boundary

[Backend handoff](BACKEND-HANDOFF.md), [identity](IDENTITY.md), [deployment](DEPLOYMENT.md) and [security](SECURITY.md) define the new service boundaries. The Node application is a modular API plus confidential BFF. Keycloak is a separate maintained identity service, not a second custom application backend. PostgreSQL has separate application and identity database roles. Durable private media stays behind a storage adapter rather than being embedded in public React assets.

```mermaid
flowchart LR
  Browser[React and local AAC data] -->|HTTPS opaque cookie| Edge[TLS edge]
  Edge --> API[Node BFF and domain API]
  Browser -->|Hosted passkey ceremony| IDP[Keycloak login origin]
  API -->|Code PKCE and token validation| IDP
  API --> AppDB[PostgreSQL app database]
  IDP --> IdentityDB[Separate identity database]
  API --> Media[Private durable media]
  API --> Worker[Isolated worker when needed]
  Worker --> AppDB
  Worker --> Media
```

The real deployment routes public login endpoints through the intended TLS edge while administration/management endpoints remain private. Browser cookies are opaque; OAuth tokens are retained server-side. Server access decisions combine the verified issuer/subject with current profile membership and operation-specific authorization. A browser-visible role or object ID is never sufficient. Any PostgreSQL RLS defense must be tested using the actual non-owner runtime role and clean pooled-connection context.

Online identity is distinct from a locally provisioned board or caregiver unlock. A disconnected device cannot receive immediate revocation or erase already downloaded data. The offline access/retention contract must balance communication availability with physical-device exposure. No plan here promises that encrypted browser assets, obfuscation or WebAssembly can stop inspection by their authorized recipient or a device owner.

Additional future directories, documented only:

```text
apps/api/          Node API, BFF, authorization and service modules
apps/worker/       optional isolated jobs using shared contracts
packages/contracts/ versioned transport and domain contracts
infra/docker/      future build and environment-specific Compose definitions
infra/identity/    reviewed future Keycloak configuration without credentials
infra/database/    application migrations and recovery procedures
```

None of these application or deployment directories is created in this planning revision. PostgreSQL is not a replacement for the local offline repository; the two have distinct authorities and versioned synchronization boundaries.
