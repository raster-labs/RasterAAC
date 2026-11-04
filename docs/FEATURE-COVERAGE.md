# Feature coverage and reconstruction boundary

Status: local implementation and integrated qualification, 4 November 2026. See [implementation register](IMPLEMENTATION.md) and [qualification](QUALIFICATION.md). Source confidence describes original evidence; neither source confidence nor code presence establishes full parity.

This catalog assigns every currently identified user-facing capability to a future milestone. It does not claim that every original Avaz feature or conditional variant is known. Discoveries must be added to this catalog and the milestone plan before their coverage is claimed. A feature cannot disappear from scope merely because its source behavior is difficult to recover.

The authoritative source workspace is `/Users/pushparaj/projects/avaz_decompiled`. The curated copy under `reference/decoded` supplies the current handoff evidence. Earlier static-only findings are historical where the decoded database or AOT analysis supersedes them. Preserve the existing sibling `avaz_rebuild`; this repository is a separate reconstruction.

## Evidence vocabulary

| Mark | Meaning | What it does not establish |
|---|---|---|
| DB | Data/schema inspected in the single decoded tablet backup | Other users, all optional fields, current state after the backup, or runtime behavior |
| AOT | Named methods, enum objects or control flow recovered from the matching compiled Flutter binary | Original Dart source, audible timing, successful service calls, or every branch |
| Runtime | Pixels and selected controlled transitions observed on Avaz 8.0.4 build335 on the Samsung tablet | React acceptance, web-browser support, or a general automated parity result |
| Static only | Manifest, resources, layouts, assets, screen names or localized labels | Successful execution or availability in this India build |
| Design | Deliberate React architecture/product behavior | Recovered original behavior |

Multiple marks are cumulative. “Static only” capabilities remain planned discovery/implementation scope; conditional availability must be recorded explicitly. A browser substitute or intentionally different policy must be labeled Design and accepted as a difference, rather than reported as exact parity.

## Milestone allocation

| ID | Planned purpose | Implementation status |
|---|---|---|
| M00 | Workspace, evidence pointers, agent responsibilities and working setup | Complete setup; subsequent implementation now authorized |
| M01 | Evidence closure, resource feasibility, supported platforms and acceptance contract | Local implementation; qualification/open gaps in implementation register |
| S01 | Threat model, security controls, identity/access and offline trust contract | Local implementation; qualification/open gaps in implementation register |
| B01 | Node/PostgreSQL/Docker foundation and operational recovery | Local implementation; qualification/open gaps in implementation register |
| B02 | Keycloak passkeys, BFF sessions and server object authorization | Local implementation; qualification/open gaps in implementation register |
| M02 | React foundation, persistent shell, routing and application state boundaries | Local implementation; qualification/open gaps in implementation register |
| M03 | Data model, import, repository, migrations and persistence | Local implementation; qualification/open gaps in implementation register |
| M04 | Picture grid, folder navigation, linked contexts and layout behavior | Local implementation; qualification/open gaps in implementation register |
| M05 | Sentence composition, speech and playback lifecycle | Local implementation; qualification/open gaps in implementation register |
| M06 | Keyboard, prediction and morphology | Local implementation; qualification/open gaps in implementation register |
| M07 | Search, saved phrases, quick access and history | Local implementation; qualification/open gaps in implementation register |
| M08 | Editor and vocabulary authoring | Local implementation; qualification/open gaps in implementation register |
| M09 | Settings, profiles and accessible input | Local implementation; qualification/open gaps in implementation register |
| M10 | Media customization and advanced actions | Local implementation; qualification/open gaps in implementation register |
| M11 | Backup, restore, offline/PWA operation and resilience | Local implementation; qualification/open gaps in implementation register |
| M12 | Onboarding, language selection and resource provisioning | Local implementation; qualification/open gaps in implementation register |
| M13 | Connected account/cloud/licensing integration on B01/B02 | Local implementation; qualification/open gaps in implementation register |
| M14 | Books, PDF/print, support and notifications | Local implementation; qualification/open gaps in implementation register |
| M15 | Integrated browser, physical-device, accessibility and parity qualification | Local implementation; qualification/open gaps in implementation register |
| M16 | Release, recovery, operational handoff and release verification | Local implementation; qualification/open gaps in implementation register |

Milestone numbering assigns ownership; it does not require every independent task to run serially. Dependencies below and the approved milestone plan control sequencing. M15 and M16 consume evidence from all included capabilities.

## Coverage catalog

Rows retain their complete acceptance scope. Implementation and open requirements are recorded in [IMPLEMENTATION.md](IMPLEMENTATION.md); no blanket completion claim applies. Gate IDs refer to [ACCEPTANCE.md](ACCEPTANCE.md).

### Foundation, data and resources

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F001 | Evidence registry, supported language/device matrix, unresolved behavior register | M01 | DB, AOT, Runtime, Static only; Design registry | Original handoff artifacts | A01: every scope decision has evidence and an accountable disposition |
| F002 | Stock symbols, language/prediction data, recorded audio and fonts | M01, M03, M12 | DB, Static only | Authorized resource source and media manifest | A01, A03, A10: missing assets are counted; accepted resource set is explicit |
| F003 | Persistent communication shell, overlays and application routes | M02 | Runtime, AOT; Design React routes | B02 | A02: mode/overlay navigation preserves communication state |
| F004 | Domain identities, vocabulary/placement separation and scoped repository | M03 | DB, AOT; Design domain adapter | M01, M02 | A03: ZID joins, original raw fields and variant identities survive import |
| F005 | Indexed local persistence, migration and transaction boundaries | M03 | Design | Storage feasibility and domain contract | A03, A11: interrupted writes/migrations preserve a usable prior version |
| F006 | Missing/corrupt/unknown-data presentation and diagnostics | M03 | DB, AOT; Design recovery | Import and asset services | A03, A10: unsupported fields remain recoverable; no silent content loss |

### Communication, navigation and language

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F007 | Twelve picture-grid capacities and stable coordinate-based placement | M04 | DB, AOT, Runtime | M03 | A04: all presets render; overflow content coordinates remain reachable |
| F008 | Folder hierarchy, breadcrumb, Back and configured Home | M04 | DB, AOT, Runtime | M03 | A04: configured home remains distinct from structural root |
| F009 | Linked folders, alias path context and field-specific overrides | M04 | DB, AOT; Runtime linked screen | M03 | A04: linked COLORS returns through DRESS; override rules are field-specific |
| F010 | Scroll/pagination, swipe, previous/next controls and viewport position | M04 | DB, AOT, Runtime | Grid resolver and input layer | A04: multi-viewport folders are complete; disabled controls reflect boundaries |
| F011 | Hidden/disabled items, gaps, spans and frozen panels | M04, M08 | DB schema, recovered AOT transitions; Design row-major adaptation; Chromium checks | Grid resolver, editor policies | A04, A08: coordinate preservation and intentional compaction are independently tested; unsampled behavior is qualified |
| F012 | Sidebar position, Home/Back/core/favorite/search/page/alert/mistake controls | M04, M07, M09 | DB settings, AOT, Runtime | Navigation and scoped settings | A04, A07, A09: visibility, action and target are separate settings |
| F013 | Auto Home, folder Auto Back and explicit-jump precedence | M04, M10 | AOT; Runtime settings only | Navigation state machine | A04, A10: explicit actions precede automatic return; invalid-target policy is documented |
| F014 | Sentence tokens, display pictures, caption/spoken-text distinction | M05 | AOT, Runtime | M03, M04 | A05: folders do not append through the ordinary add handler; repeated words remain valid |
| F015 | Speak, stop/cancel, delete, clear, auto-clear and share | M05 | AOT, Runtime; Static only for some variants | Composition and playback state | A05: stale playback callbacks cannot clear or modify newer content |
| F016 | Picture↔Keyboard composition continuity and mixed text/token editing | M05, M06 | Runtime single-token continuity; Design mixed-edit contract | Shared composition model | A02, A05, A06: switching does not reset the sentence; caret/selection behavior is explicit |
| F017 | Caption TTS, custom speech text, recorded-file selection and missing-media behavior | M05 | DB, AOT; Design error policy | Asset resolver and audio adapters | A05, A10: file classification is distinct from availability; fallback policy is declared |
| F018 | Speech policy, action-key speech, queue/cancel/progress/completion | M05, M09 | DB, AOT, Runtime settings | Playback coordinator | A05: provider events are associated with current requests; invocation is not audible completion |
| F019 | Voice/provider/language selection, speed/pitch/volume and pronunciation | M05, M09, M13 | AOT, Static only; Runtime voice screen | Provider availability and project configuration | A05, A09, A13: real available voices are used; provider units are not assumed interchangeable |
| F020 | Expressive tone selection and previews | M05, M10, M13 | Static only, AOT modules; Runtime toggle OFF | Qualified provider capabilities | A05, A10, A13: supported tones work or are explicitly unavailable |
| F021 | Data-driven alphabet/numeric/shift keyboard layouts and key sizing | M06 | Static layout JSON, Runtime | Shared text model and locale support | A06: selected supported layouts cover all defined key types |
| F022 | Long-press alternatives, diacritics, Indic signs/conjuncts and grapheme deletion | M06 | Static layout JSON, AOT modules | Locale-aware input engine | A06: composed characters and selections are edited without corruption |
| F023 | Current-word, next-word, phonetic and picture prediction | M06 | DB schema, AOT queries, Runtime settings | Language resources and prediction worker/service | A06: stale results are rejected; candidate generation and display ranking are separately qualified |
| F024 | Prediction delay, starter predictions and learned/frequency data | M06 | Static JSON, AOT partial; Design unresolved behavior | Prediction contract and data availability | A06: delay units and ranking policy are settled before their parity claim |
| F025 | Grammar, advanced grammar, custom forms and morphology replacement | M06, M08 | DB/AOT properties, Runtime happy forms | Token identity, word-type and language resources | A06: form selection replaces the intended token and preserves later edits |

### Search, personal library and authoring

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F026 | Vocabulary search, results, path display and result navigation | M07 | AOT UI/modules, Runtime entry | Vocabulary indexes and path resolver | A07: aliases, hidden items, locale and return path follow declared policy |
| F027 | Save/load phrases, phrase folders and quick-access content | M07 | DB populated tables, Static/AOT UI | Composition and scoped repository | A07: phrase/folder CRUD and reload preserve text without cross-profile leakage |
| F028 | Core words, favorites and configurable shortcut folder targets | M07, M09 | DB, AOT, Runtime | Navigation and settings | A07, A09: valid targets and linked context survive changes/import |
| F029 | Communication history and personal usage data | M07 | DB populated history, AOT modules | Local data/privacy design | A07: capture, retention and deletion policy is explicit; private contents stay out of fixtures/logs |
| F030 | Enter/exit edit, single/multiple selection, select all and editor navigation | M08 | Runtime, AOT | M04, M05 | A08: ordinary edit single taps select without speaking/appending; double-tap navigation is separate |
| F031 | Add word/folder, bulk add and in-place insertion | M08 | Static/AOT UI | Repository transactions and identity rules | A08: correct parent/preset/coordinates and no partial batch saves |
| F032 | Change/copy/paste/delete/hide/show, color and undo | M08 | Runtime toolbar; Static/AOT wider operations | Edit drafts and placement/lexical identity contract | A08: sharing versus duplication is deliberate; undo/save/cancel are consistent |
| F033 | Folder grid, arrangement, alphabetical order, Remove Gaps and Auto Back | M08, M09 | Runtime, AOT properties | Grid resolver and staged authoring | A08: one-time rearrangement is distinct from ongoing layout policy |
| F034 | Word labels, Speak As, word type, forms, gender-specific labels and image visibility | M08, M10 | Runtime, AOT properties | Speech and media model | A08, A10: settled fields load accurately; cancel discards drafts |
| F035 | Linked-folder authoring and linked-context customization | M08 | DB, AOT, Static only UI | Link resolver and override contract | A08: edits do not unintentionally mutate other occurrences or create invalid references |

### Settings, access, media and actions

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F036 | Forty-one exported settings, exact enum codes and raw-value preservation | M09 | DB JSON, AOT, Runtime | M03 and normalized settings model | A09: all 41 keys map; snapshot values are not mislabeled defaults |
| F037 | Themes, captions, color palette, word/key enlargement and strip appearance | M09 | AOT, Runtime, Static only themes | Shared design tokens and settings | A09: changes preserve target positions/content; source palette tokens are not parsed as hex |
| F038 | Language/vocabulary-scoped settings and separate global/voice preferences | M09, M12 | AOT | Scoped repository | A09: settings do not bleed across locale/vocabulary/profile boundaries |
| F039 | Communicator profiles and profile isolation | M09 | Design; limited Static only profile affordances | Product decision and repository scoping | A09: proposed profile behavior is labeled; original multi-profile UI is not claimed recovered |
| F040 | Password protection and general gender settings | M09 | Static only, AOT UI | Protection/recovery contract | A09: protection covers intended edit/settings entry points and has tested recovery |
| F041 | Touch accommodations: hold, repeat suppression, touch/release activation and visual feedback | M09 | AOT preference keys; Runtime enable OFF | Input adapter and device timing tests | A09, A15: one accepted gesture produces one activation; timing is physically tested |
| F042 | Keyboard access, switch scanning and focus/scan order | M09 | Native key bridge; Static/AOT scanning modules | Accessible input abstraction | A09, A15: supported keys/switches, stop/escape and scan order are verified on declared hardware |
| F043 | Conditional eye tracking/eye-gaze setup | M09, M13 | Static only/AOT; India feature disabled | Supported hardware/provider decision | A01, A09, A13: availability and platform limitations explicit; no false hardware parity |
| F044 | Image upload, camera, crop, local/remote symbol search and image removal | M10 | Runtime editor affordances; Static/AOT/native plugins | Media storage, permissions and resource source | A10: orientation/crop/permissions/cancel and atomic media binding work |
| F045 | GIF selection/import, loop/frame metadata and preview | M10 | Native picker, AOT properties, Static only UI | Media validation and supported browser codecs | A10: bounded import and controlled playback; preserve metadata without assuming original timing |
| F046 | Audio recording/upload, preview, replacement and removal | M10 | Runtime controls, AOT/native plugins | Microphone permissions, codecs and blob storage | A10: canceled/failed recording never overwrites a valid binding |
| F047 | Jump-to-page configuration and execution | M10 | AOT payload/control flow; Runtime option | M04 and edit validation | A10: identifier/linkedPagesetId/tagName round-trip; invalid targets have a declared policy |
| F048 | YouTube search, duration fields, action playback and offline behavior | M10, M13 | AOT payload, Static UI; Runtime option | External provider integration | A10, A13: outer/inner action discriminators remain distinct; connectivity and limits tested |

### Recovery, onboarding, integrations and delivery

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F049 | Local backup create/list/restore, vocabulary replacement and reset | M11 | Decoded backup, AOT restore path, Static UI | Repository export and transactional restore | A11: fresh-profile restore is semantically equivalent and recoverable after interruption |
| F050 | Folder export/share, append/import and folder backup browsing | M11 | Runtime folder menu, AOT, DB link model | Scoped serialization and collision handling | A11: IDs/assets/links remain valid without overwriting unrelated vocabulary |
| F051 | Automatic backups, retention and storage management | M11 | Static/AOT UI; local automatic-backup artifact | Scheduling/storage capabilities | A11: retention and quota behavior are tested; browser scheduling limits are represented honestly |
| F052 | Offline startup, PWA installation, application update and storage resilience | M11 | Design web capability | M02–M10, resource manifest | A11: installed communication resources survive network failure and application update |
| F053 | Intro, communicator name/age/role and setup grid/voice choices | M12 | Static only onboarding/configuration/AOT labels | Settings, communication defaults and resources | A12: first-run, resumed and canceled setup are deterministic |
| F054 | Language/vocabulary/gender selection and download/provisioning progress | M12 | Static/AOT UI and resource configuration | M01, M03, M06, M09 | A12: failed provisioning preserves a usable installed vocabulary and correct locale scope |
| F055 | Account enrollment, passkey sign-in, invitations/recovery and legal links; original OTP/password flows are replaced by an explicit web identity design | B02, M13 | Static/AOT original registration; Design Keycloak/passkeys | Qualified Keycloak/BFF identity and recovery policy | AB02, A13: real authorized identity flows pass; no silent email/SMS/password fallback |
| F056 | Account/device details, subscription/expiry, license activation/revocation and account deletion | M13 | Static/AOT UI and billing plugins | Entitlement/account policy and backend | A13: transitions and data consequences are explicit and tested |
| F057 | Cloud backup, remote resources and service adapters | M13 | Static/AOT modules | Project-owned services/configuration and M11 | A13: authorization, reconnect/conflict and unavailable-service behavior pass |
| F058 | Create/browse communication books and low-tech boards | M14 | Static/AOT Tools UI | Vocabulary selection and persisted book model | A14: saved book composition/reopen and missing-resource presentation work |
| F059 | PDF creation/view/export and printing | M14 | Static/AOT UI/native plugins | Grid renderer and document pipeline | A14: readable pagination, captions, symbol placement and physical print/export verification |
| F060 | FAQ/support entry points, email/WhatsApp links, notices and notifications | M14 | Runtime Menu; Static/AOT support/notification modules | Project-owned destinations and notification capabilities | A14: destinations/actions/consent are correct; disabled notifications do not block communication |
| F061 | Integrated usability, accessibility, browser and physical-tablet acceptance | M15 | Design qualification | All included feature gates | A15: evidence tied to actual builds/platforms; open gaps explicitly retained |
| F062 | Release deployment, rollback, data migration, operational and user handoff | M16 | Design release | M15 and release authorization | A16: released artifact matches qualified build and preserves local data/recovery |

### Backend identity and security additions

These are requested web-product requirements, classified **Design**. They do not assert that the original app had the same architecture. Implementation and qualification are recorded separately in the implementation register.

| Feature | Scope | Milestone | Evidence | Dependencies | Parity/acceptance gate |
|---|---|---|---|---|---|
| F063 | Threat model, scoped ASVS mapping and access/trust boundaries | S01 | Design | M01 | AS01 and SEC01: risks, owners and verifiable controls agreed |
| F064 | Node 26 TypeScript Fastify API/BFF foundation | B01 | Design | S01 | AB01, SEC08: supported runtime/plugin contract and bounded service behavior |
| F065 | PostgreSQL 18 ownership, sessions, migrations and recovery | B01, M13 | Design | S01 and version compatibility | AB01, SEC04, SEC07: least privilege, transactional isolation and tested restore |
| F066 | Docker topology, runtime secrets, private networking and build provenance | B01, M16 | Design | Deployment environment decisions | AB01, A16, SEC09, SEC10: exposure/privilege/image evidence |
| F067 | Keycloak passkey authentication and target-device support | B02 | Design | B01 and final RP/origin contract | AB02, SEC02: real enrollment/assertion, UV and replay tests |
| F068 | Credential lifecycle, enrollment bootstrap and lost-key recovery | B02, M13 | Design | Reviewed assurance/recovery policy | AB02, SEC02: no account takeover or silent downgrade |
| F069 | Confidential BFF, opaque cookies, CSRF, expiry and coordinated logout | B02 | Design | Keycloak client and server session store | AB02, SEC03: fixation/CSRF/revocation/callback tests |
| F070 | Role plus profile membership and per-object API/job authorization | B02, M13 | Design | Identity mapping and application grants | AB02, SEC04: cross-profile and stale-grant denial tests |
| F071 | Browser/API input, CSP, upload/SSRF and abuse controls | B01, M02, M10, M15 | Design | Security contract and feature adapters | AB01, A15, SEC05, SEC06, SEC08: tested controls rather than header/checklist presence |
| F072 | Server authority and realistic reverse-engineering deterrence | S01, M15 | Design | Threat model and distribution model | AS01, SEC01, SEC10: no client secret or false uninspectable-client promise |
| F073 | Offline local access versus online identity/revocation | B02, M11 | Design | Local retention/unlock policy | AB02, A11, SEC03, SEC07: availability and physical-device limits explicit |
| F074 | Security patching, audit, incident and release ownership | B01, M15, M16 | Design | Pinned builds and operational owners | A15, A16, SEC10, SEC11, SEC12: current evidence, recovery and patch responsibility |

## Feasibility constraints that affect completion

1. **Stock media is incomplete.** The audited resources exactly match only 1 of 2,146 distinct picture references. There are 2,600 referenced MP3 basenames with no match in the copied backup/base-APK media. A full offline reconstruction requires an authorized resource manifest or explicitly accepted replacement content. Placeholder rendering does not close F002.
2. **A backup is one snapshot.** The ZIP timestamp is `2026-11-03 13:49:50` without a timezone. Its 41 settings keys precede the later tablet inspection. Voice configuration and touch values are absent, even though AOT recovers their preference schemas.
3. **Provider availability is separate from code presence.** Android voice providers, authentication, billing, cloud services, image/GIF search and YouTube must use approved project-owned integrations. Their original registration or screen names do not qualify a web replacement.
4. **Conditional access needs a product/platform decision.** Eye gaze is disabled in the inspected India configuration. Switch/scanning and touch timing lack physical runtime qualification. Keep their requirements visible and resolve support in M01/M09 rather than silently shipping inert controls.
5. **Some source behavior remains incomplete.** Prediction merge/ranking, delay units, some morphology/search/media-animation variants, native-axis frozen migration variants, full override semantics, protection and all first-run/account workflows remain incompletely recovered. Use explicit Design decisions and parity exceptions where further evidence is unavailable.

## Source set and maintenance

Use `reference/decoded/populated-model-findings.md` and the companion `native-aot/aot-mapping-findings.md`, `settings-decoded-mapping.json`, `settings-aot-findings.json` and `asset-coverage.json` under that directory as the current curated technical baseline. The upstream `outputs/backup-decoding-2026-11-03/proposed-react-data-contract.ts` is a proposed adapter/domain design, not an implemented application; it is not currently copied into this repository.

Runtime screenshots and interaction records remain under `/Users/pushparaj/projects/avaz_decompiled/outputs/tablet-inspection-2026-11-03/`. Original static reports remain under its `outputs/avaz-react-blueprint-2026-11-03/`. The decoded handoff is under its `outputs/backup-decoding-2026-11-03/`.

At each milestone review, update feature status, evidence, implementation location, test result and any accepted difference. A source-confidence upgrade is not an implementation-status upgrade. A feature is complete only when its concrete acceptance evidence passes on the supported platform set.

## 4 November continuation

F011 now has normalized frozen membership, validated imports, a fixed bottom row, blank hidden slots, scoped folder navigation, caregiver authoring, removal cleanup, backup/transfer retention and source-specific browser regressions. Source behavior and deliberate row-major differences are recorded in [FROZEN-SOURCE-REVIEW.md](FROZEN-SOURCE-REVIEW.md) and [FROZEN-PANELS.md](../packages/domain/FROZEN-PANELS.md). Physical acceptance remains open.

F055/F056/F068–F070 now include invitation-only operator enrollment tooling, recipient-bound expiring profile invitations, sharing codes, two-party primary ownership transfer, credential/session controls, last-passkey protection, durable identity revocation/disable jobs and current-role enforcement. Online role checks do not restrict already-downloaded local copies. Complete loss of every credential requires the deployment's approved recovery authority; automatic email-only reset is disabled. See [identity lifecycle operations](../infra/keycloak/LIFECYCLE.md).
