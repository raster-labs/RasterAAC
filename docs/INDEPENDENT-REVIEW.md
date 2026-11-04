# Independent implementation review — 3–4 November 2026

Reviewer: a separate agent that did not author the reviewed application/API changes. This review inspected current source, reported defects to their owners, and independently exercised targeted synthetic cases. The later frozen-navigation helper authored at the integration owner's request was independently reviewed by another agent, as recorded in FROZEN-SOURCE-REVIEW.md. The reviewer authored browser regressions but did not modify the reviewed domain, React UI or API implementations. The primary agent owns final candidate acceptance.

The confirmed findings below were repaired during this review. Targeted verification passes on current source/development UI. The final Docker rebuild and complete candidate suite must include these fixes. This is bounded local engineering evidence, not full original-product parity, production approval, ASVS certification or a penetration test.

## Findings and verification

### IR-01 — P1: canceled or obsolete local media could be shared in a cloud snapshot — fixed

The original `Cloud.upload()` enumerated every blob in the profile's IndexedDB media store. Attachments are stored before a card draft is saved, and recovery retention can preserve obsolete blobs. Consequently, attaching a private recording to a draft and canceling could still upload that recording on a later unrelated vocabulary save. The generated media manifest made the blob part of subsequent shared-profile downloads.

The upload now uses [currentMediaReferences/selectCloudMedia](../apps/web/src/runtime/cloud-media.ts), and [Cloud](../apps/web/src/components/Cloud.tsx) uploads only those selected bindings. It follows current placements and their referenced fallback picture records; unused pictures, canceled draft blobs and recovery-only blobs are excluded. Missing required media rejects the transfer.

Independent verification used a fresh synthetic Chromium profile, seeded an unreferenced `canceled-draft-sentinel` media entry, intercepted all account/cloud endpoints, and invoked the actual cloud Save UI at the development server. Result: zero media POSTs, no sentinel in the uploaded manifest, successful snapshot save. No real server account or external upload was used. The source regression also covers an unused picture record and missing required media.

Affected gates: SEC07, A10, A13. Retained local recovery blobs remain a separate storage-retention concern; this fix prevents their implicit online sharing.

### IR-02 — P1: malformed normalized import fields could poison a saved profile — fixed

A valid-checksum native backup could previously contain a structured object in `overrides[].ZLINKED_PAGESET_ID`. `validateBoard`, `exportBackup` and `parseBackup` accepted it, while the board-index path calls `sourceId` on that value and throws. Because activation follows persistence, the imported active profile could fail again on reload. Object-valued `phrase.folderName` and `source.notice` similarly passed validation but were invalid React children in Library.

[Domain validation](../packages/domain/src/model.ts) now checks both override identifiers and their targets, normalized picture/source/card/action fields, timestamps, phrases/history, diagnostics and root mappings. Unknown source values continue to be preserved in raw records; they do not bypass the normalized runtime contract.

Independent verification constructed five synthetic backups with correct recalculated checksums and malformed phrase folder name, source notice, linked override identifier, YouTube time, or picture record. Every case now rejects with `DataValidationError` at `parseBackup`. This complements the data owner's atomic no-write tests and source-compatibility checks; it does not establish compatibility with every unknown original backup version.

Affected gates: A03, A11, SEC05, SEC07.

### IR-03 — P2: edit-mode double-click did not open folders — fixed

The first click immediately opened the card Editor modal. A normal second click therefore could not reach the folder's double-click handler. The toolbar advertised a double-tap navigation action that could not reliably execute. A real Chromium `dblclick()` on Feelings in edit mode remained on Home.

[App](../apps/web/src/App.tsx) now separates selection from properties: one tap selects, **Edit selected** opens properties, and double-click opens a folder or word editor. Independent Chromium verification on current source returned `happyVisible=1` and `editorDialog=0` after edit-mode Feelings double-click. The parent added a full workflow regression.

Affected gate: A08. Physical touch double-tap timing remains part of device qualification.

### IR-04 — P1: an imported span could stall alphabetical layout — fixed

Normalized validation accepts positive safe-integer spans. The first alphabetical-layout implementation iterated every declared span cell when reserving and testing positions. A synthetic card with `rowSpan=Number.MAX_SAFE_INTEGER` passed `validateBoard`, making that loop effectively unbounded on the browser main thread. The existing renderer had clipped spans to the current page, so this was introduced by the new arrangement path.

[Arrangement](../apps/web/src/runtime/arrangement.ts) now clips reservation and fit work to the visible preset geometry, matching the renderer. Independent verification accepted the same synthetic boundary fixture and completed its arrangement immediately. The parent additionally owns aggregate work limits and the full candidate regression. Source spans are preserved rather than silently rewritten.

Affected gates: A03, A04, SEC05.

### IR-05 — P2: Mistake removed composed content — fixed

The prior sidebar handler deleted the last sentence token and spoke a hardcoded announcement. The original compiled `CommunicationModeSideBar.getMistakeWidget` callback at `0xad96e8` only selects and speaks the original/custom announcement; it does not dispatch a sentence deletion. Its default phrase is “I made a mistake.”

The [sidebar](../apps/web/src/App.tsx) now leaves composition intact and uses [mistakeAnnouncement](../apps/web/src/runtime/arrangement.ts), respecting `mistake_button_audio_type` and `mistake_button_audio_data`. A fresh synthetic Chromium probe enabled Mistake, composed a caption, invoked the actual button, and observed unchanged sentence text plus the expected speech request. Speech was mocked for this content/state assertion; this does not qualify audible playback or imported recording availability.

Affected gates: A05, A09.

### IR-06 — P1: revoked sessions could finish destructive requests after a resource-lock wait — fixed

Profile deletion checked session freshness before waiting for the profile lock. Revoking that session while the request waited did not prevent the deletion once the lock became available. [Auth.assertCurrent](../apps/api/src/auth.ts:77) now rechecks the live session, account state, expiry and required authentication age after resource locks; its session share lock orders the subsequent write against revocation. The guard is wired into profile and media mutations, with fresh authentication repeated for profile deletion and membership changes.

The [lifecycle regression](../apps/api/test/lifecycle.test.ts) holds the profile lock, starts the actual DELETE request, waits until PostgreSQL reports that request blocked, deletes its session, then releases the profile lock. The response is 401 and the profile remains. This reviewer independently executed the current real-PostgreSQL suite with that case: 10 passed, zero skipped. Affected gates: SEC03, SEC04, SEC11.

### IR-07 — P2: session revocation could deadlock against an authenticated writer's account foreign key — fixed

With the new session guard, a writer holds a session share lock before inserting a backup/media/mutation row whose actor foreign key needs an account key-share lock. Lifecycle revocation previously held `FOR UPDATE` on that account before deleting sessions. If revocation acquired the account between the writer's session lock and foreign-key insert, each transaction waited for the other; PostgreSQL could abort the sign-out request. The identity key is immutable, so lifecycle serialization now uses `FOR NO KEY UPDATE`, which remains exclusive against other lifecycle changes while permitting foreign-key key-share access. The lock compatibility is documented in [PostgreSQL 18 row locks](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-ROWS).

The regression holds a real writer session lock, waits for the revoke-others endpoint to block, completes the actor-referencing backup insert, commits, and verifies successful revocation. It passed in this reviewer's independent 10-test PostgreSQL run. Affected gates: SEC03, SEC08, SEC11.

### IR-08 — P2: an earlier selective-session retry could strand the global login barrier — fixed

A failed individual-session revocation remained pending when a later global logout succeeded. Completion originally cleared `identity_pending` only if *all* jobs were finished, so the old selective job kept the barrier set; when that selective job later succeeded, its branch did not clear the barrier. The account could remain unable to sign in despite completed global revocation.

[Identity job completion](../apps/api/src/identity-admin.ts:58) now serializes account reconciliation and treats only unfinished global identity intents as blocking global login. Selective session retries remain recorded; successful provider-wide logout supersedes them for login eligibility. The failure-injection fixture verifies global logout releases the barrier while an older selective job is still pending, then successfully retries that job. It passed in the independent PostgreSQL execution. Affected gates: SEC02, SEC03, SEC08.

## Later caption, arrangement and phrase review

The caption implementation was checked against the named AOT getter `VocabularyItem.tagName` at `0x710754`. It reads `child_gender` and chooses `tagNameMale`, `tagNameFemale` or `tagNameNeutral` only for the six adjective/phrase **colour tokens**, not arbitrary part-of-speech metadata. Null falls back to the base label; an explicitly empty form remains empty. Current derived captions preserve the saved base and coordinates. Web profile scoping, offering all three forms, and leaving voice selection unchanged are declared web adaptations to the native global/language-dependent preferences.

Independent fresh-profile Chromium verification exercised Editor feminine-form save, preferred-form selection, card activation, base-caption editing and reload. The derived caption appeared in the sentence, the editor retained the original caption, reload preserved the choice, and no page error occurred. Current source wiring also applies derived captions to search, local predictions and communication-book output. Eight focused caption/arrangement/prediction tests were independently run and passed at that point; later expanded candidate counts belong to the primary agent.

The compiled alphabetical policy has two enum names, `defaultArrangement` and `alphabetical`. The inspected grid branch reserves CATEGORY slots and sorts the other captions into free positions; its comparator compares integers numerically when both parse as integers, otherwise lowercased strings. This is separate from a one-time stored-coordinate rearrangement. The web implementation retains saved coordinates, including when toggling back to stored layout. Its handling of spans, hidden cards, tie ordering and editing presentation remains a bounded web contract, not exhaustive native runtime equivalence.

[Phrase domain operations](../packages/domain/src/phrases.ts), import/validation and [PhraseLibrary](../apps/web/src/components/PhraseLibrary.tsx) were independently inspected. Explicit normalized folder arrays remain authoritative, so deleting an imported folder does not resurrect it from immutable raw tables. IDs/default flags/references are validated, operations build new boards before persistence, and Undo is restricted to its expected revision. A fresh synthetic Chromium flow passed empty-folder creation, phrase save, rename, duplication with phrases, deletion retaining phrases in Unfiled, Undo and reload. Both restored original and copy retained their phrase; no JavaScript error occurred. This review did not independently qualify AVRT ingestion; that review is assigned separately.

The tablet image's 24 core cards use the 40-position preset; the former footer printed `board.grid`, not the collection count. The two empty rows preserve configured geometry. The label was clarified. Sidebar height follows the grid through flex stretching; the screenshot does not show 16 missing cards.

The later frozen-panel implementation and independent browser review are recorded in [FROZEN-SOURCE-REVIEW](FROZEN-SOURCE-REVIEW.md). Seven synthetic scenarios passed in both desktop Chromium and tablet emulation across the separately recorded runs. Native axis migration remains opt-in and several geometry/authoring choices are explicit web adaptations; this is not full native or physical-device parity. The source snapshot contains no frozen rows.

## API and deployment review

The reviewed API checks current database membership for resource operations, validates mutation Origin plus CSRF token, and keeps provider tokens in server-side encrypted sessions. OAuth callback state is single-use and browser-bound; PKCE, nonce, issuer/audience and fresh-authentication checks are present. Backchannel logout verifies signed issuer/audience/event claims before deleting sessions.

The earlier grant-revocation repair is present in [authorization](../apps/api/src/authorization.ts): writes lock the profile first, then query current membership in a separate READ COMMITTED statement. The PostgreSQL regression actually waits for a blocked writer before committing revocation. This exercises the race rather than merely asserting helper return values. Profile creation rechecks the account's enabled state after taking its lock. Migration 002 removes runtime UPDATE/DELETE/TRUNCATE privileges on audit events. Communicator snapshot responses remove normalized history and raw HISTORY tables.

Media paths are reconstructed from validated UUIDs, rather than request/imported paths. Allowed MIME/header checks, per-file/profile limits, `nosniff` and a sandbox CSP are present. Complete codec decoding/transcoding and aggregate abuse/capacity qualification remain outside the current evidence. No original Avaz endpoint or extracted credential is used by the application adapters reviewed here.

Production Compose requires explicit hosts, promoted image digests and externally provided secrets. It exposes the TLS edge, keeps database/management services private, separates migration/runtime credentials, and uses nonroot read-only service roots with dropped capabilities. The privileged secret/volume initializer is a separate no-network initialization exception. Runtime source files under `infra/secrets` are explicitly included despite the general secret-directory ignore rule.

On 4 November this reviewer independently executed all ten current API tests against isolated `avaz_test` PostgreSQL using the hardened `avaz-react-api-test:local` container, current source/test mounts and `infra/api/test-entry.mjs`; all passed with zero skips. This includes invitation recipient binding/concurrent single acceptance, ownership transfer authorization/freshness, concurrent credential-removal rejection, last-key retention and recovery from a provider deletion that succeeded before returning an error. The lifecycle provider is synthetic in that fixture. Real Keycloak virtual-WebAuthn lifecycle qualification remains a separate identity-owner result; physical authenticators and production deployment are not established by this run. No additional demonstrated cross-profile authorization bypass was found in the bounded source review. That statement does not imply absence of vulnerabilities.

## Identity-job recovery tool and account UI follow-up

The local operator tool `scripts/identity-jobs.mjs` was independently reviewed at SHA-256 `27861f0f456accff29e14eebd8bc1c732fb27f6a755dadd5ad44baca6b8604e8`. Its exact embedded database program was exercised against isolated `avaz_test`, changing only the connection destination after the original boundary checks. Synthetic fixtures verified status redaction, an eligible failed-job dry run with no writes, explicit apply changing only retry metadata and adding one audit event, unchanged login barrier/cutoff, and rejection of completed, active, unknown, already-retried and concurrently locked jobs. Synthetic accounts, jobs and audit events were removed and cleanup verified. No live identity job was retried.

Separate mocked-Docker CLI checks verified malformed arguments reject before Docker; remote endpoints, mismatched project/service/workspace labels and stopped containers reject before execution; and omitted arguments select read-only status. These checks exercise the outer guards but are not a live Docker retry. The ignored harnesses and receipt are `.local/independent-identity-jobs-review.mjs`, `.local/independent-identity-jobs-cli.mjs` and `.local/identity-jobs-independent-review.json`. No blocking tool defect was found within this local operator scope.

The account follow-up source review checked bounded, single-use, same-account authentication return context without stored/replayed mutations, and the Activity view's redacted field rendering, role gate and stale-response cancellation. Two auth-intent unit tests passed independently. A focused eight-case desktop/tablet browser run had seven passes and one tablet self-revoke interruption: the retained trace records Vite hot updates and `common.tsx` Fast Refresh invalidation during its click, resetting the view. This is not recorded as a clean eight-case acceptance or a demonstrated product defect. The integration owner subsequently reported all 64 final stable-Docker browser cases passing, including this account workflow; that clean candidate run is separate from the retained interrupted HMR run. Activity isolation and same-account return checks passed in both layouts; browser account APIs were mocked and do not replace server authorization evidence.

## Retained local revision recovery follow-up

The new recovery repository API and Library panel were independently reviewed. Preview reads the source profile, retained board and referenced local media coherently; validates normalized fields, media identity/type/header/digest and limits; and returns a bounded preview. Restoration repeats those checks, creates a new profile with copied required media, strips active `web_cloud_*` tracking, and preserves raw/source/settings/frozen data. The final IndexedDB transaction checks the source revision and exact retained-board serialization before writing. It does not overwrite the source profile.

Five recovery data-test groups passed in this reviewer's independent execution, including missing/corrupt/type-mismatched media and stale/pruned/removed snapshots. An additional ignored harness, `.local/independent-recovery-guard.ts`, deliberately pauses the final snapshot digest after the coherent read and changes either the current source revision or the retained snapshot. Resuming rejects both at the final guarded commit; no partial copy exists and the current source remains intact. The two isolated synthetic databases were removed afterward. This specifically exercises the final transaction guard rather than relying on incidental asynchronous timing.

The UI invalidates preview state on profile/revision changes and only activates a committed separate copy. No blocking defect was found in this source and IndexedDB scope. The integration owner subsequently reported all 64 final stable-Docker browser cases passing, including retained-revision workflows. This reviewer's Node/fake-IndexedDB tests do not establish browser eviction durability or off-device backup recovery.

## Private LAN setup review and physical-device baseline

The separate LAN configuration was reviewed without starting its services or changing trust stores. It fixes public app/login DNS origins, keeps identity administration and database ports private, binds only the selected RFC1918 interface on HTTP/HTTPS, and disables lifecycle mutations until the live policy verifier succeeds. The internal CA requires deliberate client trust; this source review does not establish trusted HTTPS or passkeys on the physical tablet.

The initial LAN helper could follow a remote Docker context. It now checks the effective Unix Docker endpoint before Docker operations. Six independent synthetic guard checks passed, including explicit remote hosts, remote contexts, malformed context names and a remote context overriding a local host setting. These used a mocked Docker executable and made no network/container changes. The final twelve LAN identity and operator-bootstrap guard tests also passed independently, including durable evidence when bootstrap disable succeeds but logout fails. The operator transport confines administration to the selected private project/network, passes secrets through captured stdin/output to an ephemeral hardened helper, and keeps enrollment links in private records. No LAN identity was enrolled and no external message was sent.

A read-only native Avaz baseline was captured on the connected SM-T295 on 4 November: Android 11/API30, landscape 1280×800, Avaz 8.0.4/build335. Its visible page had 8 columns and 5 continuous rows, an empty sentence strip and no separately visible frozen strip. This does not prove the frozen setting is disabled or establish frozen behavior. No native card, setting or sentence input was changed. Screenshot/UI evidence is confined to ignored, private `.local/device-2026-11-04`; no vocabulary captions or private rows are reproduced here. The tablet subsequently auto-locked and Chrome required its first-run setup. After the user completed that setup, a CDP connection became available without changing browser/debugging policy. A dedicated test tab was used for the later React checks.

The silent physical Chrome check passed with a uniquely named synthetic profile: folder/Back navigation, sentence composition, freeze authoring, frozen-folder navigation/Back and reload persistence. Input was programmatic CDP pointer input on the real tablet, not manual touch. Selection/action speech was disabled before card activation. A first attempt stopped on an ambiguous test locator for the duplicate Settings saved notices, cleaned its synthetic profile and verified unchanged original hashes/active ID; the locator was scoped and the later attempt passed. These are distinct runs. The original local profile count was zero. Final cleanup removed the synthetic profile/media/snapshots and the owned Chrome tab, restored the active ID and draft state, and verified unchanged original record hashes. The temporary screen WakeLock was released, only the created USB mappings were removed, and native Avaz was brought back to the foreground. No audio was invoked during that silent run; its listening check was skipped without a readiness response. The later user-coordinated audio run is recorded separately below.

Actual Chrome reported a 961×433 CSS viewport, DPR1.33125, five touch points, secure context and availability of both credential APIs. `isUserVerifyingPlatformAuthenticatorAvailable()` returned true. No credential was created or asserted. Android's reduced user-agent string is not used to replace the ADB-confirmed Android11 device version.

**IR-09 — P2: frozen row below the physical landscape viewport — fixed in the bounded 40-position check.** The original layout was 817 CSS pixels tall in a 433-pixel-high browser viewport, putting the frozen row at y670 and requiring whole-page scrolling away from the sentence strip. Its 80-pixel header, generous sentence/toolbar dimensions and 465-pixel minimum panel height caused the overflow. The short-landscape CSS now compacts those controls and places navigation controls in two columns while retaining stored card slots.

An independent reload on the actual tablet confirmed the final CSS `index-BwQHPe80.css` and JS `index-B718x5co.js`. Both viewport and document measured 961×433; the frozen row occupied y377.01–429.00. Minimum observed card height was 48.26 pixels and navigation height 62.27 pixels. Main slot row/column values were unchanged, and frozen-folder → word → Back worked. A real ADB screenshot was visually inspected with sentence, grid and frozen row visible together. This qualifies that bounded picture-mode layout, not every preset, caption size, manual input method or orientation. Android CDP full-page screenshots repeated viewport content and were not relied on for visual acceptance.

Private evidence is `.local/device-2026-11-04/react-device-receipt.json`, `physical-layout-before.json`, `physical-layout-after.json`, `react-physical-viewport.png` and `react-physical-compact.png`. Browser speech capability was read without playback: nine local voices, default-marked `de_DE`, English `en_GB`/`en_US` available, no `en_IN`. API availability and voice enumeration do not establish audible output or a successful physical passkey ceremony.

## Later coordinated physical speech attempt

After the silent run was fully cleaned up, the user confirmed they were beside the tablet and ready to listen. A new owned tab, fresh preservation baseline and separate synthetic profile were used. Automatic card/action speech was disabled, an available local `en_GB` voice selected, and the exact sentence “Hello, this is a speech test.” entered. The first setup attempt timed out before profile creation because Chrome remained behind native Avaz; it made no speech request. One bounded retry after bringing Chrome forward succeeded.

Exactly one actual app Speak click was invoked at 07:26:56 UTC on 4 November. Instrumentation observed the real utterance's start at 07:26:57 and end at 07:27:00, with one request, the exact phrase/selected voice and no error. Playback was not mocked. **Root integration follow-up: the user confirmed “Yes, clearly audible.”** This confirms audible output for this one selected-voice phrase, separately from successful callbacks; it does not establish every voice, offline availability or broader speech timing.

No OS volume, lock/debugging policy or native Avaz content was changed, and no recording or credential ceremony occurred. The audio profile/media/snapshots and owned Chrome tab were removed; original record hashes, active ID and drafts were verified unchanged; temporary USB mappings were removed; native Avaz was again confirmed foreground. The final private receipt is `.local/device-2026-11-04/audio-pass/audio-receipt.json`. This is separate from the earlier silent and layout receipts. Native screen/path equivalence is not claimed: the final native UI hierarchy differed from the initial capture even though no native card/settings/typing input was sent.

## Remaining acceptance boundaries

- Broader Samsung/tablet voice/offline/timing acceptance, manual touch, switch input and passkeys; Safari/other browsers and physical print. The recorded physical Chrome checks used programmatic CDP input only.
- Production enrollment, lost-key/last-credential recovery, operator authentication, stable RP/origin configuration and real-user lifecycle.
- Proxy-aware/distributed rate limiting and aggregate storage/capacity. Current API rate limits see the direct proxy address; they are not qualified as per-user multi-tenant protection. Large media request parsing also precedes handler authentication, although bodies are bounded.
- Off-host encrypted backup custody, retention/reconciliation, measured restore/RPO/RTO, complete account/provider erasure, update/rollback and promoted-image provenance. Local recovery tooling is being qualified separately.
- Licensed stock media, original prediction/morphology resources, remaining source keyboard/frozen/gender variants, external providers and commercial workflows listed in the implementation register.

The caregiver passphrase is a local convenience against accidental changes. It is not online authorization or protection against the device owner. Browser code and downloaded data remain inspectable, and an offline local copy cannot be instantly revoked. These constraints are described in the product documentation rather than represented as impossible reverse-engineering protection.

No private database rows, communication text, recordings, real identities or tokens were copied into this review report. Synthetic browser probes used ephemeral contexts; the cloud probe intercepted its network requests. See [qualification](QUALIFICATION.md), [implementation](IMPLEMENTATION.md), [security self-review](SECURITY-REVIEW.md), and [API evidence](../apps/api/test-results.json) for their distinct scopes.
