# Personal phrase folders — implementation evidence

Implemented locally on 2026-11-03. This note covers M07 personal quick-access authoring, not a claim of complete original UI parity.

## Recovered contract

- `reference/decoded/populated-database-schema.sql:113–132` defines separate `ZQUICKACCESSFOLDERS` and `ZQUICKACCESSCONTENT` tables. Folder joins use `Z_FOLDER_IDENTIFIER`; `Z_PK` remains separate source metadata.
- The recovered snapshot contains five folder rows and 28 content rows. Repeated `Z_DATA_IDENTIFIER` values must not collapse content rows. The adapter assigns unique web phrase IDs while retaining each original row.
- AOT `avaz_vocabulary/src/model/quick_access/quick_access_folders_model.dart`, `primaryKeys` at `0xaa6080`, confirms folder-identifier identity; `fromDBJson` at `0xaa63ec` reads `Z_IS_DEFAULT == 1`. The same model constructs a virtual History folder at `0xbf737c`; web History remains separate from persisted personal folders.
- AOT `avaz_keyboard/src/bloc/quick_access/quick_access_bloc.dart` contains rename-message, delete-selected-items, rename-folder, save-message-to-new-folder, and save-message-to-existing-folder handlers. Folder deletion calls `deleteAllForFolder` at `0xcba1ac`. Data-layer deletion invokes the undo manager; this establishes mutation/undo capability, not exact original screen choreography.
- Source flags do not establish an editing lock or the user's preferred save destination. They are preserved as metadata. No provider or physical-device behavior was inferred from these methods.

## Web behavior and data preservation

`Board.phraseFolders` is an optional normalized collection of `{id, name, isDefault?, raw?}`. Each `Phrase` retains its own stable ID, folder ID/name, optional source-default flag, and raw row. Imports retain all source folders, including empty folders. Existing schema-version-1 backups without this collection derive it from preserved source rows and legacy phrase metadata on first authoring operation.

An explicitly present collection, including `[]`, is authoritative. Removing a folder therefore cannot resurrect it from the original raw tables after reload or backup restore. Source data is an immutable import archive: editing or removing active phrases does not erase their original raw rows from a complete backup. This distinction is stated in the folder-management UI.

The library supports empty-folder creation, rename, duplicate-with-contents, save to existing/new folder, phrase text editing, bulk move/copy/delete, and folder deletion with explicit keep-in-Unfiled/move/delete choices. Keeping contents is the default web adaptation; delete-with-contents matches the recovered source capability. New names are trimmed and unique case-insensitively; existing source names and unknown fields are retained. Copied records receive fresh normalized IDs and personal default flags; their raw provenance is preserved.

`settings.web_phrase_folder_id` is a separate preferred save target. Deleting that folder clears its preference. `addPhrase(board, text)` uses the preferred folder; an explicit `folderId: null` saves Unfiled. The root App owns sentence-strip integration.

All helpers return an immutable candidate Board. The existing repository validates before one atomic revision commit and rejects stale revisions. One-step UI undo is available only while the current profile revision exactly matches the change. Switching profiles remounts the authoring component, preventing selection/draft transfer. Native backup/export preserves the new optional collection without a schema-version change.

## Verification and limits

- `npm run test -w @avaz/domain`: 23/23 passed, including eight new phrase groups. Coverage includes all 28 synthetic repeated-identifier rows, empty folders, raw/default preservation, legacy derivation, all deletion strategies, moves/copies, preferred-target behavior, checksum-valid malformed imports, actual IndexedDB revision conflict/no-commit behavior, and backup round trips.
- `npm run typecheck -w @avaz/domain` and `npm run typecheck -w @avaz/web`: passed.
- Read-only real-source compatibility check: 62,504 placements, 4,502 pictures, 41 settings, 28 unique normalized phrases, five source folder identifiers retained; raw tables/settings semantically unchanged after native backup round trip. No private labels or content were logged or copied into this project.
- Independent reviewer reported a clean isolated Chromium flow: create empty folder → save phrase → rename → duplicate with contents → delete original keeping phrases Unfiled → undo → reload. Both folders retained their phrase and no page errors were observed.
- Durable `tests/phrases.spec.ts` regression: `AAC_TEST_URL=http://127.0.0.1:5188 npx playwright test tests/phrases.spec.ts` passed 2/2 in desktop Chromium and tablet-sized Chromium. It verifies sentence-strip saving into the preferred folder, rename, bulk move, deletion retaining phrases, undo, reload and persistent empty folders. Tablet emulation does not qualify the physical Samsung device or iOS Safari. `npm run build -w @avaz/web` also passed.
- Original tablet phrase-folder screens, audible timing, and physical accessibility remain unqualified by this task. The preserved source-default flag has no invented lock behavior. Deleted source records remain in the preserved raw archive; secure erasure is not implemented by library deletion.

AVRT import was also integrated into the Library import tab as a staging-only component. Its archive validation and browser lifecycle tests belong to the data-import owner; the existing explicit import-as-new confirmation controls persistence.
