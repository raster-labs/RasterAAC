# Acceptance and qualification plan

Acceptance contract, established 3 November 2026. Local implementation and qualification have begun under the user’s later full-development authorization. Current passing evidence and outstanding gates are recorded in [QUALIFICATION.md](QUALIFICATION.md) and [IMPLEMENTATION.md](IMPLEMENTATION.md). The cases below remain requirements; their presence alone does not mean they passed.

The feature IDs and milestone assignments in [FEATURE-COVERAGE.md](FEATURE-COVERAGE.md) are the coverage contract. The upstream `/Users/pushparaj/projects/avaz_decompiled` workspace remains authoritative; `reference/decoded` is the curated working copy. Evidence from the original Android application must never be presented as qualification of a future browser implementation.

## Acceptance rules

- Record the tested revision/build, fixture version, platform/browser version, screen size/orientation, relevant settings and actual result. A screenshot alone establishes a visual state; it does not establish speech completion, persistence or event causality.
- Separate source compatibility assertions from proposed React behavior. When the new product intentionally differs, record the original evidence, chosen behavior, user impact and acceptance decision.
- Use synthetic fixtures for destructive editing, phrases/history, accounts and failure cases. Keep copied personal data, recordings, identifiers and secrets out of committed fixtures, screenshots, telemetry and public test artifacts.
- Every included feature must have a passing result or an explicit unresolved/unsupported disposition. Do not mark a milestone complete by hiding an unresolved control, substituting a mock integration, or narrowing its requirements without recording that change.
- Static-only and unsampled features require additional discovery or an explicit Design contract. The known feature inventory is broad, but the complete original application has not been exhaustively recovered.
- Define numeric performance/timing targets during M01 using the chosen device/browser and communication scenarios. This plan does not invent achieved latency or reliability numbers.

## Recovered source invariants

These assertions come from the decoded database, bounded AOT inspection and controlled runtime observations. They should become adapter/state-machine tests where applicable. They are narrower than whole-application parity claims.

| ID | Source invariant | Required validation |
|---|---|---|
| SRC01 | The Android AAC interface is Flutter hosted by MainActivity. Supporting manifest Activities handle native services; folders are in-Flutter grid transitions, not new Android AAC Activities. | React routes, overlays and board state preserve a shared composition session. Do not model every folder as an Android-like Activity lifecycle or reset state on route remount. Browser history and AAC Back have explicit, separate behavior. |
| SRC02 | Application identities are `ZPAGESET.ZID` and `ZPICTURE.ZID`, distinct from SQL `Z_PK`. There are 62,504 page-set rows, 4,502 pictures and 12 structural roots in this snapshot. | Import joins use ZID. Count and orphan audits reproduce the snapshot before normalization; source identifiers remain traceable. |
| SRC03 | For grid 40, structural root is 10008; configured HOME is 46500, a child of that root. | `root_identifier` maps to configured home, not automatically to the artificial root. Home reset and grid selection do not confuse these identities. |
| SRC04 | Capacities are 1,2,3,4,8,15,24,40,60,77,96,117. Base rows×columns are 1×1,1×2,1×3,2×2,2×4,3×5,4×6,5×8,6×10,7×11,8×12,9×13. | Test each capacity and retain content coordinates beyond a single viewport. For example, rows in a 40-cell folder may exceed row 4 without being invalid. Do not repack on every resize. |
| SRC05 | Coordinates are zero-based. Serial calculation uses row×supplied-column-count+column. `ZLEVEL_ID` groups preset variants and is not hierarchy depth; some variants have different picture IDs. | Preserve preset-specific records, placement identity, slots and intentional gaps. Test preset changes without assuming all level-group records are interchangeable. |
| SRC06 | All 66 sampled linked-folder pointers resolve to folder ZIDs. Link source has no children, target has children. DRESS47399 contains COLORS alias47534→46845. | Keep source occurrence, resolved content parent and actual navigation path distinct. Back from linked COLORS returns through DRESS. Validate cycles/dangling pointers in synthetic datasets even though none were found here. |
| SRC07 | AOT confirms enabled override→base→default1 and coordinate override→base→zero. Image and color have their own fallbacks. | Test null/empty/zero separately; never infer one universal merge policy for all override fields from the empty override table. |
| SRC08 | `D` maps to CATEGORY; `ROOT` and `MORPH` map to generated morphology types; other values, including sampled `T`, fall back to TEMPLATE. Snapshot structural roots are D, not ROOT. | Decoder preserves raw discriminator and compatibility interpretation. Unsupported values are visible to diagnostics without discarding source data. |
| SRC09 | Extra properties are JSON arrays of objects merged in encounter order; later duplicate keys win. Empty properties serialize as an empty string. | Round-trip representative/unknown properties and empty/null distinctions. A malformed payload fails or is quarantined atomically under the declared import policy. |
| SRC10 | Jump outer type is `jumptopage`; optional payload fields include identifier, linkedPagesetId and tagName. YouTube outer type is `youtube`; inner discriminator is `youtubeVideo`. Payloads are JSON lists containing objects. | Synthetic jump/YouTube editor round trips preserve the distinction and duration strings. No populated jump/YouTube payload exists in this backup, so label these tests AOT-derived. |
| SRC11 | In the audited ordinary immediate branch, speech is invoked before the add-to-message-box event is enqueued. Grid routing is separately enqueued; these operations are not universally awaited. | Test independent composition, playback and navigation effects. Never assert a universal append→audible speech→jump sequence or equate invocation order with audible/render completion. |
| SRC12 | Ordinary add-to-message-box handling excludes EDIT mode and CATEGORY items. Edit single taps select; a separate double-tap route can navigate. MORPH_FORM dispatches morphology replacement. | Folder taps do not append folder tokens through the ordinary handler. Edit selection neither speaks nor composes. Morphology updates the intended token. |
| SRC13 | In the audited ordinary non-category branch, a jump with a nonnull identifier is handled before Auto Home; otherwise Auto Home precedes folder Auto Back. A failed later lookup can still have suppressed auto-return. | Cover all combinations. React import/editor target validation is recommended Design behavior; any different invalid-jump behavior must be documented rather than silently called original parity. |
| SRC14 | Nonempty audioData overrides caption as speech input. It can be text or a file reference. File classification includes path checks and substring checks for `.mp3`, `.wav`, `.m4a`; it does not verify existence. | Preserve raw input and normalize a separate speech-source union plus availability. Missing/failed-file fallback is a declared React policy; it was not established in the audited original wrapper. |
| SRC15 | Provider future completion is not necessarily audible completion. Stop clears queue and stops active playback in the audited provider path. | Request identity/cancellation generations guard late events. Completion, failure, cancellation and queue advancement receive separate tests. |
| SRC16 | Speech storage codes:0=message-box-only,1=everything,2=words-only. Navbar:1=left,2=right. Caption position:0=above,1=below. Caption size:0=none,1=small,2=medium,3=large,4=caption-only. Color:0=none,1=solid,2=stripe. Zoom:0=none,1=slow,2=medium,3=fast. | Import/export all supported codes and retain raw unknown values. Runtime enum indices differ from some storage codes. Getter fallback does not establish fresh-install defaults. |
| SRC17 | Zoom helper slow/medium/fast Duration values are 1,500,000/1,000,000/750,000 microseconds. NO_ZOOM has a large helper value; disabled behavior is separate. | Do not implement NO_ZOOM as a 100-second animation. Helper values alone are not accepted end-to-end animation, tap or speech timing. |
| SRC18 | Backup contains exactly 41 settings keys. Voice config/service/engine are separate locale-scoped preferences; touch and volume are global. Typical typed preferences also support vocabulary scope. | Verify all 41 mappings and scope isolation. Voice/touch current values absent from the backup remain unknown until explicitly configured or separately evidenced. |
| SRC19 | Current-word and phonetic query families order by frequency descending and limit to 20 candidates; next-word queries use parent context and the same limit. | Test candidate generation independently of final displayed ranking/deduplication. Do not assume 20 visible buttons. Prediction-delay integer units and full merge policy remain unresolved. |
| SRC20 | Placement labels/images/audio and semantic palette keys can differ from shared picture data. | Preserve occurrence-specific overrides. Palette tokens such as adjective/noun are not CSS hex strings. Missing resources produce a truthful resolvable state. |

## Original runtime reference and its limits

The observed original application was Avaz Android 8.0.4 build 335 on the connected Samsung SM-T295 tablet running Android 11. Those observations do not qualify Chrome or the proposed React application on that device.

| Capture set | Reliable reference | Limitation/acceptance use |
|---|---|---|
| 01–03 | HOME→DRESS→linked COLORS visual state; right rail; menu and settings category layout | The initial linked screen was observed, not a controlled full traversal or Back test. |
| 07–26 | Strip/picture/keyboard/voice/accessibility settings and 12 grid choices; global 40; Auto Home OFF; touch accommodations OFF | Values are user state, not factory defaults. No setting was intentionally saved. |
| 32–38 | Controlled empty FEEL board→happy token/enlarged tile→happy/happier/happiest; Picture→Keyboard→Picture and Menu round trips preserve happy | One-token controlled result; not proof of arbitrary restart, mixed text or asynchronous speech behavior. |
| 41–43,46,48–52 | Editor toolbar, selection, folder options, settled word forms and None/YouTube/Jump choices | No word/folder mutation, recording or advanced action was intentionally committed. |
| 47 versus48 | A transient editor state differs from settled data | Wait for settled state before visual assertions; do not use transient None/pink as the stored word type. |
| 54–57 | Cancel prompted discard; explicit discard then Done returned to communication | Prompt alone is not a proven dirty-state defect. Final state preserved externally changed composition. |
| 04 and39 | Actual pixels show state different from intended scripted action | Concurrent physical interaction prevents event attribution. These frames are not golden results for navigation/deletion tests. |

Use the original `interaction-log.jsonl`, screenshot files and `runtime-navigation-evidence.json` together. Old “remaining unknown” notes may be superseded by later AOT evidence, but their runtime-test limits remain valid. Future comparisons need a controlled session, a known initial fixture and no simultaneous physical interaction. No new device actions are authorized by this planning document itself.

## Planned acceptance gates

### A01 — Scope, resources and feasibility (M01)

Establish the supported platform/language matrix, evidence registry, architecture decisions, measurable responsiveness targets and licensed/project-owned resource sources. Inventory every referenced image/audio/language resource with provenance and checksum. The current audit matches only 1 of 2,146 image references exactly and none of 2,600 referenced MP3 basenames in the copied media. M01 accepts the inventory, provenance/availability assessment and a named acquisition or replacement plan; complete asset delivery is not an entry gate for unrelated local core work. M10/M12 verify delivered coverage and M15 qualifies the selected complete resource set. Placeholder rendering does not close those later media-parity gates.

Resolve conditional scope for eye gaze, switch/scanning, premium voices, cloud accounts, billing, multiple profiles and iOS before claiming support. Keep unsupported and unresolved features visible in the catalog. Discovery completion does not imply implementation has started or passed.

### AS01 — Security and access design (S01)

Use [SECURITY.md](SECURITY.md) SEC01–SEC12, [IDENTITY.md](IDENTITY.md) and [DEPLOYMENT.md](DEPLOYMENT.md) to establish actors, protected resources, trust boundaries, profile authorization, recovery and offline data behavior. Map the applicable ASVS versioned requirements; a design review is not a penetration-test or compliance result. Fix the credential RP/origin strategy before real enrollment and assign production domain, storage, key and incident owners. Record browser/container inspection and disconnected-revocation limits explicitly.

### AB01 — Backend database and Docker foundation (B01)

Qualify pinned Node 26/Fastify/plugin and PostgreSQL/Keycloak compatibility. Test request/response contracts, SQL parameterization, transaction failures, runtime DB privileges, ownership isolation and resource bounds. Inspect built image layers and artifacts for secrets; test private port/admin exposure, non-root identities, restricted capabilities, health/readiness, graceful shutdown and failed dependencies. Demonstrate backup/restore and migration recovery with disposable data. Validate the actual Compose/network/image configuration after implementation; a JSON planning contract cannot pass this runtime gate.

### AB02 — Passkeys sessions and authorization (B02)

Exercise hosted Keycloak enrollment and passkey login with required user verification, final test RP/origins and real supported authenticators. Reject replay, wrong callback/origin/issuer/audience, absent or invalid session, cross-profile IDs and stale grants. Qualify recovery, credential addition/removal, step-up, session rotation/expiry, CSRF and application/IdP logout. Browser storage, URLs and service workers must contain no OAuth bearer tokens. Reauthorize jobs and queued sync before access. Keep local offline communication and server identity visibly distinct; test the physical tablet rather than inferring compatibility from its Android version.

### A02 — Foundation and shell (M02)

Verify communication shell, route loading/error states, overlays, focus return, orientation handling and navigation boundaries. Picture/Keyboard and Menu/settings transitions preserve composition and the intended board context. Browser Back/Forward and AAC Back follow their documented separate contracts. React render/remount behavior must not produce accidental audio, lost tokens or duplicated initialization.

### A03 — Data, import and persistence (M03)

Reproduce source counts, ZID joins, roots, preset groups and 66 pointers. Use fixtures for duplicate IDs, orphan parents, link cycles, malformed extra properties, unsupported types, unknown settings, content coordinates outside the viewport and unavailable assets. Preserve unknown/raw source fields needed for a lossless import record. Validate before commit; interruption or failure leaves the previous active vocabulary usable. Test reload, repository migration and quota failure on real browser storage rather than only an in-memory adapter.

### A04 — Grid and navigation (M04)

Exercise all 12 presets, zero-based coordinates, overflow rows, stable gaps, disabled/hidden cards and each supported folder arrangement. Use the concrete HOME46500→DRESS47399→COLORS47534/46845 path and verify Back context. Test direct folders, links, multi-viewport scrolling, boundaries, swipe, shortcuts, Home, missing targets and cycles. At M04, test explicit jump/Auto Home/Auto Back combinations through synthetic AOT-derived resolver fixtures. M10 reruns these as end-to-end action-editor/media integration cases; M04 does not wait for M10. Qualify frozen panels/spans only with verified fixtures and behavior; current empty/one-span samples do not prove those paths.

### A05 — Composition and audio (M05)

Cover repeated word taps, rapid alternating words/folders, strip hidden/visible, picture/text rendering, delete/clear/share and mode continuity. Verify category/edit exclusions and all speech policies. Exercise browser TTS, available recordings, custom spoken text, missing media, playback errors, interrupted playback, mute/volume, app background/foreground and voice unavailable states.

Use fake adapters for deterministic event permutations and real-device listening/observable completion for actual speech qualification. Delay and reorder start/progress/completion/error callbacks; cancel an old request while a new sentence is composing; confirm stale events cannot clear, highlight or advance the wrong content. Test queued speech and repeated taps without assuming ordinary navigation awaits TTS. Publish a declared missing-media and auto-clear policy, including its trigger/revision rules.

### A06 — Keyboard, prediction and morphology (M06)

Validate all selected supported layout key types, weighted geometry, numeric/shift modes, long-press alternatives, undo, alert and mode switch. Test grapheme clusters, Indic signs/conjuncts, punctuation, selection/caret movement and deletion. Starter/current/next/phonetic/picture predictions are independently configurable. Responses carry text/caret/context revision and cannot overwrite later input.

Qualify candidate SQL-equivalent behavior separately from the newly specified merge/ranking policy. Test missing prediction corpora, empty results and rapid edits. Use happy/happier/happiest as one reference, then synthetic regular/irregular/custom forms and multi-token sentences. Verify replacement targets and speech behavior. Prediction-delay units/behavior must be resolved or explicitly specified as Design before acceptance.

### A07 — Search, phrases and history (M07)

Test search by caption/spoken-text according to the chosen contract, aliases, locale, hidden items, empty query, no results and returning from a result path. Exercise saved phrase/folder create, rename, move, load, delete, cancel and reload. Test favorite/core target persistence and invalidated targets. Define history capture, retention, delete/export and profile boundaries; use synthetic phrases and ensure logs/screenshots do not reveal actual private history.

### A08 — Editor (M08)

Test single/multiple selection, edit-mode double-tap navigation, bulk/in-place creation, copy/paste, hide/show, color, deletion and undo. Verify placement versus shared lexical identity, link-context changes and preset variants. Save only valid staged changes atomically. Cancel returns to original data; dirty-state confirmation follows actual changes under the proposed contract. No asynchronous editor initialization may silently overwrite a subsequent user edit.

Exercise folder grid/Auto Back/arrangement and Remove Gaps separately. Compare source coordinates before and after explicit compaction. Validate invalid parents/targets, overlapping placements, canceled media input and failed persistence. Reopen/reload saved edits to prove persistence rather than relying on the current DOM.

### A09 — Settings, profiles and access (M09)

Round-trip all 41 exported settings and the confirmed enum codes. Test scoped language/vocabulary/profile changes, global touch/volume settings and locale voice preferences. Distinguish imported snapshot values, getter fallbacks and selected product defaults. Apply caption/theme/sidebar changes without silently relocating vocabulary or losing composition. Sidebar alert visibility must not be assumed to control the separate keyboard alert key.

Test keyboard-only operation, visible focus, meaningful names/roles, focus containment/return for dialogs, screen-reader traversal and alternatives to pointer-only gestures. Touch accommodation tests cover hold threshold, cancellation before threshold, repeat suppression, touch-versus-release activation and feedback. Use physical timing tests for the declared device; automated event dispatch alone is insufficient. Scanning/switch and eye-gaze acceptance requires explicitly supported hardware, mapping, focus/scan order, escape/stop and recovery. Do not claim the original disabled India eye-gaze feature works on the web.

Proposed profile isolation and password protection require clear recovery/data-access behavior. Verify that switching profiles does not expose another profile's phrases, history, recordings or preferences. Any multi-profile UI remains a Design feature until original workflow evidence is recovered.

### A10 — Media and advanced actions (M10)

Test permission grant/deny/revoke, upload/camera cancellation, orientation, crop, unsupported formats, oversized files, GIF frames/loops and media disposal. Test microphone recording, preview, cancellation, upload, replacement and persistent asset bindings. Failed media writes must not leave a card pointing at a nonexistent newly created asset.

Round-trip jump and YouTube wire formats from synthetic AOT-derived fixtures. Check linked jump context, null/missing targets, duration formatting, start/end/max limits, online/offline/error states and returning to communication. Qualify any mid-animation media behavior separately from ordinary TTS. Browser embedding/media restrictions and real provider availability must be tested when enabled, not simulated as a completed integration.

### A11 — Backup and offline resilience (M11)

Export a synthetic profile, restore into a fresh repository and compare semantic vocabulary/settings/assets/phrases data. Test replacement versus append, ID collisions, links across selected folders, unknown fields, corrupt/truncated archives, missing blobs, path traversal, oversize payloads, storage quota and interrupted restore. A failed import leaves the previous active state intact. Keep the legacy embedded archive key out of the web bundle; define authorized legacy-import handling separately from the web-native backup format.

Exercise offline cold launch with provisioned resources, failed downloads, service-worker update, reload during update, tab close/reopen, backgrounding, multiple tabs if supported and low-storage recovery. Distinguish verified browser persistence from requested persistence. Auto-backup scheduling/retention must reflect actual browser capability; inaccessible cloud services cannot prevent use of local communication data.

### A12 — Onboarding and languages (M12)

Test fresh setup, resume after interruption, invalid/missing fields, back/cancel, selected role/age/grid/voice, language change and resource provisioning failure/retry. Confirm the selected home/preset/locale/settings scope is correct after completion. Already installed vocabulary remains available during optional provisioning. First-run defaults must come from the product contract or recovered configuration, not from the sampled user's backup.

### A13 — Backend and external services (M13)

Extend the B02 passkey identity with real authorized enrollment/invitation, recovery, session expiry, offline/reconnect, sign-out, account/device details, license/entitlement changes and account deletion. Original OTP/password affordances do not require adopting a weaker web authentication path; record the deliberate identity design difference. Use project-owned service configuration and test identities; original application endpoints or embedded credentials are not the new product's integration contract. Mock screens are development aids and do not pass this gate.

Cloud backup/resource sync requires conflict, interrupted transfer, authorization and restore tests. External voice/image/GIF/YouTube providers require actual capability and error tests. Subscription/billing functionality passes only against the selected product's integration and user/data consequences. Do not imply reproduction of original Avaz commercial entitlements.

### A14 — Books, PDF, support and notifications (M14)

Create/reopen/edit synthetic communication books, select folders/cards and export readable PDFs. Inspect generated pages at target print size for cut-off symbols, captions, pagination, gaps and color/monochrome clarity. Verify browser print/export and an actual print workflow when printing is declared supported.

Verify support/legal/help destinations and external-app fallback. Notifications require request/deny/revoke, supported background behavior, dismissal and safe routing without destroying communication state. Declined notifications or unavailable support services must not block local AAC use.

### A15 — Integrated qualification (M15)

Run complete communication and caregiver workflows across the declared matrix below. Combine rapid input, speech, navigation, editing, offline changes, backup/reload and settings changes to expose shared-state failures. Include usable touch targets, contrast/theme variants, text scaling, focus order, screen-reader checks and realistic motor-access scenarios. Audit console/runtime errors, memory/resource cleanup, persistent-data integrity and agreed responsiveness targets. Complete the security mapping and independent negative tests in SECURITY.md for the implemented build; passing feature parity alone does not qualify authorization or deployment security.

Use representative screenshot comparisons with identical locale, grid, settings, fixtures and viewport; dynamic voice/media state needs appropriate tolerances and separate behavioral assertions. Record accepted visual/behavioral differences. An emulator, desktop responsive viewport or unit-test pass does not qualify the physical tablet or iOS Safari.

### A16 — Release and handoff (M16)

Verify that digest-pinned Docker release artifacts correspond to the qualified revision and configuration, including Node, Keycloak, PostgreSQL, private networking and runtime secret delivery. Exercise installation/update, rollback or recovery, schema migration, offline boot and restore using release builds. Deliver the supported-feature/platform matrix, known limitations, backup/recovery instructions, service configuration ownership and operational diagnostics. Deployment is a separate authorized action; this plan and setup do not themselves publish the application.

## Proposed platform matrix

Exact browser versions and supported release ranges are fixed and recorded during M01/M15, not assumed from this planning date.

| Target | Current evidence | Planned qualification |
|---|---|---|
| Physical Samsung SM-T295, Android 11, selected supported Chrome/browser version | Original native Avaz observed; React/browser behavior unqualified | Primary tablet candidate: touch, landscape/portrait policy, speech/recording, permissions, storage, offline/PWA, background/recovery and accessible input |
| Desktop Chromium on the development desktop | No React implementation or browser qualification | Development/desktop candidate: mouse/keyboard, resizing, focus/screen reader, storage, import/export, speech/media and print |
| Physical iPhone/iPad Safari, only if included by the user in supported scope | No original or React qualification on this platform | Conditional target: audio activation/lifecycle, codecs, microphone/camera, persistent storage, offline/home-screen behavior, touch and VoiceOver; requires actual device evidence |
| Other browsers/devices or eye-tracking/switch hardware | Unqualified unless explicitly added | Add exact target, capability contract and physical evidence before support claims |

## Evidence required at handback

For each milestone supply a concise change summary, feature IDs covered, source invariants preserved, Design differences, tests and platform/build identity, sanitized screenshots where useful, unresolved defects and next dependencies. Commit meaningful fixtures and repeatable checks with the implementation when they validate consequential behavior; do not create tests that merely repeat the implementation.

The acceptance ledger should distinguish `NOT STARTED`, `IMPLEMENTED / UNQUALIFIED`, `ACCEPTED`, `UNRESOLVED` and explicitly scoped `UNSUPPORTED`. Source confidence remains a separate field. Release requires all included feature gates to be accepted and every excluded/conditional feature to have a visible disposition; it does not require pretending that all original behavior was recovered.
