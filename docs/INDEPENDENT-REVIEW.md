# Independent implementation review — 3 November 2026

Reviewer: a separate agent that did not author the reviewed application/API changes. This review inspected current source, reported defects to their owners, and independently exercised targeted synthetic cases. It did not modify implementation files. The primary agent owns final candidate acceptance.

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

## Later caption, arrangement and phrase review

The caption implementation was checked against the named AOT getter `VocabularyItem.tagName` at `0x710754`. It reads `child_gender` and chooses `tagNameMale`, `tagNameFemale` or `tagNameNeutral` only for the six adjective/phrase **colour tokens**, not arbitrary part-of-speech metadata. Null falls back to the base label; an explicitly empty form remains empty. Current derived captions preserve the saved base and coordinates. Web profile scoping, offering all three forms, and leaving voice selection unchanged are declared web adaptations to the native global/language-dependent preferences.

Independent fresh-profile Chromium verification exercised Editor feminine-form save, preferred-form selection, card activation, base-caption editing and reload. The derived caption appeared in the sentence, the editor retained the original caption, reload preserved the choice, and no page error occurred. Current source wiring also applies derived captions to search, local predictions and communication-book output. Eight focused caption/arrangement/prediction tests were independently run and passed at that point; later expanded candidate counts belong to the primary agent.

The compiled alphabetical policy has two enum names, `defaultArrangement` and `alphabetical`. The inspected grid branch reserves CATEGORY slots and sorts the other captions into free positions; its comparator compares integers numerically when both parse as integers, otherwise lowercased strings. This is separate from a one-time stored-coordinate rearrangement. The web implementation retains saved coordinates, including when toggling back to stored layout. Its handling of spans, hidden cards, tie ordering and editing presentation remains a bounded web contract, not exhaustive native runtime equivalence.

[Phrase domain operations](../packages/domain/src/phrases.ts), import/validation and [PhraseLibrary](../apps/web/src/components/PhraseLibrary.tsx) were independently inspected. Explicit normalized folder arrays remain authoritative, so deleting an imported folder does not resurrect it from immutable raw tables. IDs/default flags/references are validated, operations build new boards before persistence, and Undo is restricted to its expected revision. A fresh synthetic Chromium flow passed empty-folder creation, phrase save, rename, duplication with phrases, deletion retaining phrases in Unfiled, Undo and reload. Both restored original and copy retained their phrase; no JavaScript error occurred. This review did not independently qualify AVRT ingestion; that review is assigned separately.

The tablet image's 24 core cards use the 40-position preset; the former footer printed `board.grid`, not the collection count. The two empty rows preserve configured geometry. The label was clarified. Sidebar height follows the grid through flex stretching; the screenshot does not show 16 missing cards.

Frozen-panel parity remains open. Compiled evidence establishes `frozen_panel`, grid-specific frozen records and a toggle path that invokes `enableFrozenPanel` across roots and can move stored items. A sticky visual panel alone would not reproduce that migration behavior; the source snapshot contains no frozen rows. No frozen behavior was invented or accepted in this review.

## API and deployment review

The reviewed API checks current database membership for resource operations, validates mutation Origin plus CSRF token, and keeps provider tokens in server-side encrypted sessions. OAuth callback state is single-use and browser-bound; PKCE, nonce, issuer/audience and fresh-authentication checks are present. Backchannel logout verifies signed issuer/audience/event claims before deleting sessions.

The earlier grant-revocation repair is present in [authorization](../apps/api/src/authorization.ts): writes lock the profile first, then query current membership in a separate READ COMMITTED statement. The PostgreSQL regression actually waits for a blocked writer before committing revocation. This exercises the race rather than merely asserting helper return values. Profile creation rechecks the account's enabled state after taking its lock. Migration 002 removes runtime UPDATE/DELETE/TRUNCATE privileges on audit events. Communicator snapshot responses remove normalized history and raw HISTORY tables.

Media paths are reconstructed from validated UUIDs, rather than request/imported paths. Allowed MIME/header checks, per-file/profile limits, `nosniff` and a sandbox CSP are present. Complete codec decoding/transcoding and aggregate abuse/capacity qualification remain outside the current evidence. No original Avaz endpoint or extracted credential is used by the application adapters reviewed here.

Production Compose requires explicit hosts, promoted image digests and externally provided secrets. It exposes the TLS edge, keeps database/management services private, separates migration/runtime credentials, and uses nonroot read-only service roots with dropped capabilities. The privileged secret/volume initializer is a separate no-network initialization exception. Runtime source files under `infra/secrets` are explicitly included despite the general secret-directory ignore rule.

The API author's current real-PostgreSQL results and platform author's real-Keycloak virtual-WebAuthn results were inspected, not independently re-executed by this reviewer. No additional demonstrated cross-profile authorization bypass was found in the bounded source review. That statement does not imply absence of vulnerabilities.

## Remaining acceptance boundaries

- Physical Samsung/tablet speech, touch, switch input and passkeys; Safari/other browsers; physical print and audible timing.
- Production enrollment, lost-key/last-credential recovery, operator authentication, stable RP/origin configuration and real-user lifecycle.
- Proxy-aware/distributed rate limiting and aggregate storage/capacity. Current API rate limits see the direct proxy address; they are not qualified as per-user multi-tenant protection. Large media request parsing also precedes handler authentication, although bodies are bounded.
- Off-host encrypted backup custody, retention/reconciliation, measured restore/RPO/RTO, complete account/provider erasure, update/rollback and promoted-image provenance. Local recovery tooling is being qualified separately.
- Licensed stock media, original prediction/morphology resources, remaining source keyboard/frozen/gender variants, external providers and commercial workflows listed in the implementation register.

The caregiver passphrase is a local convenience against accidental changes. It is not online authorization or protection against the device owner. Browser code and downloaded data remain inspectable, and an offline local copy cannot be instantly revoked. These constraints are described in the product documentation rather than represented as impossible reverse-engineering protection.

No private database rows, communication text, recordings, real identities or tokens were copied into this review report. Synthetic browser probes used ephemeral contexts; the cloud probe intercepted its network requests. See [qualification](QUALIFICATION.md), [implementation](IMPLEMENTATION.md), [security self-review](SECURITY-REVIEW.md), and [API evidence](../apps/api/test-results.json) for their distinct scopes.
