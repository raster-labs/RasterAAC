# Implementation register — 3 November 2026

The user authorized full milestone development after the planning setup. Local application code and the Docker stack now exist. This register distinguishes implemented behavior from unresolved original parity and release gates. None of the remaining requirements is silently removed from scope.

## Runtime and structure

- `apps/web`: React 19, Vite 8, TypeScript. Picture/keyboard composition, overlays, editor, media, settings, local/cloud library, books and help. Static assets and SQLite WASM are precached; identity/API responses are excluded.
- `packages/domain`: typed boards, placements, pictures, actions, preserved source rows/settings, all twelve presets, original starter pack, import validation, backup checksums and folder transfer and phrase-folder metadata.
- `apps/web/src/data`: bounded SQL.js module worker, IndexedDB transactional snapshots, revision checks, per-profile immutable media, native backup restore and recovery states.
- `apps/api`: Fastify 5 API/BFF, PostgreSQL migrations, OIDC PKCE/state/nonce/JWKS, opaque hashed sessions, encrypted refresh tokens, CSRF, current profile roles, snapshots, private media, backups and redacted audit.
- `infra`: digest-pinned Node 26/PostgreSQL 18/Keycloak/Caddy, separate database/runtime/migration credentials, read-only nonroot services, local-only enrollment capture, development and separate production Compose definitions.

Local edge: http://localhost:8089. Ports 5173 and 8088 were occupied by unrelated services and were left untouched. Production hosts, RP domain, TLS, promoted image digests and secret ownership remain deployment inputs.

## Milestone implementation

| Milestone | Local implementation | Remaining qualification or resource work |
|---|---|---|
| M01 / S01 | Evidence, initial English India scope, resource inventory and trust/security boundaries | Full original assets/corpora; production operators and platform decisions |
| B01 | Node/PG/Docker, role separation, migrations, health, input and resource limits | Production backup/key custody, sizing, patch ownership, off-host recovery |
| B02 | Real Keycloak resident UV passkey enrollment/login; PKCE BFF, fresh-auth gates, logout/revocation and object grants | Physical authenticators, production enrollment/recovery and operator authentication |
| M02 | React shell, overlays, shared composition, drafts across authentication, responsive layout | Full target browser/device matrix |
| M03 | Actual SQLite joins/import, source IDs, raw data, 41 settings, atomic IDB, validated native backups | Additional source versions and corrupt-input corpus beyond current fixtures |
| M04 | Twelve coordinate grids, pagination, alias Back context, scoped layout overrides, hidden gaps, spans, jump/automatic-return priorities | Frozen-region semantics and original continuous scroll variants; physical motor planning validation |
| M05 | Token/text composition, saved forms, TTS selection, audio fallback, stop, protected auto-clear, sharing | Real device audible timing, native/premium voices, expressive tones and pronunciation parity |
| M06 | 23 recovered keyboard layouts, shift/numeric keys, accessible character alternatives, grapheme-safe caret editing, caret-aware picture/prefix/context predictions and saved forms | Language-specific/Indic composition qualification, phonetic/ranking/delay rules and full morphology |
| M07 | Search with paths and caption forms, phrase-folder create/rename/duplicate/delete, phrase edit/move/copy, preferred save folder, guarded Undo, local history opt-in and profile isolation | Original specialised quick-access variants and physical acceptance |
| M08 | Card/folder CRUD, multiselect, bulk add, hide/show, copying, deliberate compaction/alphabetizing, undo, linked override editing and derived alphabetical folder display | Frozen panels and every advanced source edit interaction |
| M09 | Display/speech/navigation settings, recovered caption forms and Mistake announcements, raw source preservation, profiles, caregiver convenience lock, hold/repeat/switch input | Unknown source setting behavior, touch release variants, hardware/accessibility and locale-scope acceptance |
| M10 | Bounded exact-path bulk image/audio import, crop, GIF preservation, recording, custom speech, jump and consented YouTube adapter | Stock asset corpus, remote symbol/GIF/video search, precise GIF timing, physical media permissions/codecs |
| M11 | Complete profile/media backup, staged restore, password-supplied original AVRT import in a bounded worker, folder transfer, two recovery revisions, storage persistence, offline shell | Additional archive formats/low-memory devices, browser eviction/version-upgrade drills and original backup scheduling semantics |
| M12 | Resilient local starter setup, name/grid choices, profile creation and local pack import | All original onboarding choices, licensed multilingual packs and production account provisioning |
| M13 | Private account snapshots/media/backups, membership grants, explicit two-device conflict handling, disabled-account API | Billing/entitlements, real invitations/recovery, remote voices/resources/notifications and account provider deletion |
| M14 | Named book selection, word-list export, print/Save as PDF and offline help | Physical print/PDF matrix, real support destinations and delivery services |
| M15 | Synthetic data/runtime/API tests, desktop/tablet-sized Chromium workflows, real Keycloak virtual-WebAuthn | Physical tablet, audible/touch checks, other browsers and external penetration review |
| M16 | Pinned deployment definitions, operator guidance, encrypted backup and successful disposable database/media restore drill | Production staging/restore/upgrade, signing/provenance promotion, RPO/RTO and release authorization |

The milestone register remains in progress where its complete acceptance contract is unmet. A local implementation does not close the broader milestone simply because its core screen works.

## Deliberate web behavior

The starter vocabulary is original example content with emoji, not a copy of licensed Avaz symbols. Imported absent picture files show a missing-image indication; an absent recording explicitly falls back to caption TTS. Imported file names never trigger arbitrary remote downloads.

Picture and keyboard modes share a message; switching to text and editing words can replace rich token bindings with text tokens. Sentence drafts are private to the current tab in sessionStorage and survive the authentication round trip. History is separately opt-in, bounded to 200 entries, and can be cleared. Cloud upload of history requires its own opt-in.

Editing a linked view permits recovered row, column and visibility overrides. Caption/media/action changes require opening the original folder. Copying a folder creates a linked occurrence. Explicit alphabetical arrangement or Remove Gaps changes positions; normal activation and hiding do not compact the board. Large imported boards keep a smaller in-memory undo history; IndexedDB retains the two preceding committed states.

The caregiver passphrase is a convenience against accidental edits. It is not server authentication or protection against a device owner. Browser-owned local data remains accessible to the unlocked device. Passkeys and server grants govern online access independently.

All cloud operations are explicit, with optimistic revisions and idempotent retry handling. Download creates a separate local copy; data is not silently merged. File media is verified before committing restored profiles. Server roles are owner/caregiver/communicator/auditor, with endpoint-specific permissions and fresh authentication for privileged changes.

The local HTTP exceptions are restricted to localhost development. Do not expose the development identity administrator on a LAN. Physical tablet testing needs an appropriate secure origin/RP configuration or a separately qualified loopback tunnel.

## Open requirements are not accepted scope reductions

The detailed F001–F074 catalog remains the backlog. In particular, frozen panels, all source keyboard/Indic/prediction behavior, specialised quick-access variants, additional encrypted archive formats, commercial licenses, licensed resource delivery, real-user recovery and notification integrations are not complete. They require further implementation, resource/provider selection or device evidence. This build must not be described as a full-parity or production-qualified replacement.

## Additional recovered behavior and explicit adaptations

Caption forms follow the recovered `child_gender` and `tagNameMale`/`tagNameFemale`/`tagNameNeutral` behavior for six adjective/phrase **colour** categories; the base caption remains unchanged. Empty overrides remain distinct from null. Web preferences apply per profile and offer all three forms, whereas native scoping/options differ by locale. Voice selection is independent. Sentence tokens remember their initial caption so custom speech survives the selected caption form; subsequently editing a sentence word uses its new text.

A folder’s persistent `folderArrangement=alphabetical` policy derives its display while reserving category slots. Full integer captions compare numerically; other captions compare lowercase strings. Stored coordinates are preserved, and the editor shows them. The separate toolbar Alphabetize command deliberately rewrites coordinates after confirmation. The web extension keeps hidden-card slots and clips span work to visible page geometry. More than 10,000 cards or 100,000 visible span cells causes an explicit stored-position fallback. Search and book output use the displayed arrangement. Source references and independent verification are in [INDEPENDENT-REVIEW.md](INDEPENDENT-REVIEW.md).

The Mistake action speaks its original or configured announcement without deleting message content. Referenced local announcement audio is retained in recovery/cloud transfer; AVRT imports use exact paths to bind included recordings. Unused draft recordings remain excluded from cloud upload.

AVRT compatibility supports traditional ZipCrypto and unencrypted ZIP with stored/DEFLATE entries. A known password must be supplied; no extracted application key is bundled. All entries must pass path, bounds and CRC checks before preview; CRC is not author authentication. The original archive was independently imported in Chromium with 62,504 placements, 4,502 pictures, 28 phrases, five phrase folders and one included recording. AES/ZIP64, unsupported attachments and unknown passwords remain outside this adapter. Original private contents remain excluded from distribution.

The phrase library retains empty source folders, original defaults and all 28 phrase rows. Web defaults are explicit and separate from source default flags. Folder deletion lets the caregiver keep, move or deliberately delete its phrases; raw source tables stay archived unchanged.
