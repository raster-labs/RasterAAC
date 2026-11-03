# Decoded backup: data model and React import findings

This report supersedes the initial schema-only limitation for this one copied tablet backup. The original backup remains unchanged. An exact string embedded in the matching installed AOT binary decoded the authorized local archive; full ZIP CRC verification and JSON parsing succeeded, followed by all-entry CRC verification. Keys and personal rows are omitted. The private extraction contains the SQLite database, settings JSON and one MP3. The reusable decoder refuses to overwrite that extraction and can validate another copy in a new output directory.

## Storage and integrity

`DefaultData.sqlite` is 7,380,992 bytes, `PRAGMA user_version=3`, and `PRAGMA integrity_check=ok`. It has 22 tables and 11 indexes, with no declared foreign keys. Compared with the base APK's `Data.sqlite`, all 21 shared tables have identical column definitions; the live backup adds `android_metadata` and four lookup indexes (`PGID_INDEX`, `PGPARENTID_INDEX`, `PICID_INDEX`, `PICTAGNAME_POS_TYPE_INDEX`). It is the newer page-set model, not the legacy `ZPICMODEDICT` model.

| Table | Rows | Interpretation |
|---|---:|---|
| ZPAGESET | 62,504 | Layout-specific placements, folders and artificial roots |
| ZPICTURE | 4,502 | Reusable picture/lexical metadata |
| ZROOTPAGE | 12 | One artificial root mapping for each grid preset |
| ZQUICKACCESSCONTENT | 28 | Saved phrase records; contents not reported |
| ZQUICKACCESSFOLDERS | 5 | Saved phrase folder records; names not reported |
| ZUSERHISTORY | 10 | History records; contents not reported |
| ZPAGESETOVERRIDES / ZFROZENPAGESET | 0 / 0 | Schema exists; no live examples in this snapshot |
| ZPICMODEDICT / ZSETTINGSDATA | 0 / 0 | Legacy vocabulary/settings tables unused in this snapshot |
| Prediction/morphology/audio-index tables | 0 | These empty tables do not prove absence of app features; external resources and AOT code matter |

The full nonpersonal table counts and declarations are in `populated-database-inventory.json` and `populated-database-schema.sql`. The settings backup is a separate JSON artifact, audited in the companion settings report.

## Identity, hierarchy and linking

`ZPAGESET.ZID` is the application identity, distinct from SQL `Z_PK`. All 62,492 nonroot `ZPICTURE_ID` references resolve to `ZPICTURE.ZID`; zero resolve to its `Z_PK`. Every nonroot parent resolves to another `ZPAGESET.ZID`. All 12 artificial roots have parent `-1` and null picture references. Parent chains have maximum depth 7, no unresolved IDs and no cycles in this snapshot.

AOT independently confirms `PagesetItem.primaryKeys` emits `{ZID: identifier}` at `pageset_item.dart:998–1049` (address `0x711c38`). Thus a React importer must never substitute Z_PK for ZID, even where accidental numeric matches exist.

The `root_identifier` setting identifies the configured home folder, not necessarily an artificial database root. For the inspected 40-cell preset, `ZROOTPAGE.ZPAGESET_ID=10008`; configured Home is folder `46500`, whose parent is `10008`.

There are 66 nonnull pointers. Every one is a `D` folder source with no children, pointing to a `D` target with children, the same language/grid and the same picture ID. All pointers resolve by ZID; no target itself has a pointer. The combined children-and-pointer graph has no cycles in this snapshot. This proves a concrete linked-folder representation; import validation should still handle cycles in other datasets.

A built-in navigation example, independently observed in the UI:

| Role | ZID | Parent | Pointer | Children |
|---|---:|---:|---:|---:|
| Home | 46500 | 10008 | null | see aggregate inventory |
| DRESS folder | 47399 | 46500 | null | 15 |
| COLORS link inside DRESS | 47534 | 47399 | 46845 | 0 |
| Original COLORS folder | 46845 | 46829 | null | 15 |
| FEEL folder | 47239 | 46500 | null | 40 |
| happy word | 47276 | 47239 | null | 0 |

Link-source and link-target COLORS share picture ID `500056`. Preserve the user's navigation path separately from the resolved content parent, so Back can return through DRESS after viewing linked COLORS.

`ZTYPE` storage values in this snapshot are `D` (6,342 placement rows, 343 pictures) and `T` (56,162 placement rows, 4,159 pictures). No T row has children. AOT's getter explicitly maps D to CATEGORY, ROOT to ROOT_MORPH and MORPH to MORPH_FORM, with all other values falling back to TEMPLATE. ROOT/MORPH therefore describe generated morphology item types; do not mistake them for this backup's artificial root rows, which are stored as D.

## Grid geometry and motor-planning implications

The backup contains capacities 1, 2, 3, 4, 8, 15, 24, 40, 60, 77, 96 and 117. AOT base configurations and observed columns support viewport dimensions, in rows × columns: 1×1, 1×2, 1×3, 2×2, 2×4, 3×5, 4×6, 5×8, 6×10, 7×11, 8×12, 9×13. Folder overrides and frozen-panel adjustments remain separate configuration stages.

Coordinates are **zero-based content coordinates**, not coordinates constrained to one visible page. In the 40-cell preset, columns range 0–7 while rows extend to 12; in the 15-cell preset, columns range 0–4 while rows extend to 19. Rejecting a row merely because it exceeds visible rows would discard valid scrolling/paginated content. All stored spans currently equal one, and there are zero duplicate `(parentId,row,column)` sibling positions. Larger spans remain schema-supported but unsampled.

AOT `VocabularyItem.calculateSerialNum` (`vocabulary_item.dart:1725–1811`, `0xcadff0`) calculates `row * suppliedColumnCount + column`, choosing override row/column when nonnull, otherwise base values, otherwise zero. It corroborates row-major content ordering. The exact presentation split across scroll viewports, axis swaps and frozen panels still requires the respective UI handlers; use content coordinates and viewport offsets as separate React state.

`ZLEVEL_ID` is not hierarchy depth or row number. It groups corresponding placement variants across grid presets: 5,217 distinct groups; 5,202 have 12 variants, five have six, and ten have five. There are no duplicate `(ZLEVEL_ID,ZGRID_SIZE)` pairs. AOT has `getPagesetItemsForLevelId`, selecting by ZLEVEL_ID. In 168 groups the picture ID varies across presets, so retain per-preset fields rather than assuming all variants are interchangeable copies.

## Extra properties, labels and colors

35,632 placements have nonempty `ZEXTRA_PROPS`, all valid JSON arrays containing one object in this snapshot. Keys found:

| Key | Placements | Value shape |
|---|---:|---|
| scrollType | 6,318 | string, always `vertical` here |
| audioData | 33,656 | string: file-like reference or speech text |
| imageData | 431 | string image path |

AOT `VocabularyItemProperties._getJson` (`vocabulary_item_property.dart:1073–1333`, `0x723bcc`) decodes the array and copies entries from each map into one map in encounter order; later duplicate keys win. `toTextData` (`:1547–1614`, `0x725c88`) emits an empty string for no properties, otherwise wraps the JSON object in square brackets. Preserve original text and unknown keys while normalizing.

The AOT parser also recognizes `tagNameMale`, `tagNameFemale`, `tagNameNeutral`, `gifFrameCount`, `gifLoopCount`, `isImageHidden`, `isAutoBack`, `gridSize`, `folderArrangement`, and `custom_morphs`. GIF counts/grid size are nullable integers; image-hidden/auto-back are nullable booleans; folderArrangement is a string enum name; custom_morphs accepts a list converted to string-to-string maps. These properties are supported by code but absent from populated extra-properties examples here. Empty morphology tables cannot reveal automatic inflection rules.

All placements carry tag-name text; 3,900 nonroot placement tags differ from their referenced picture tag. Preserve placement labels. AOT `imagePath` checks placement `imageData` first, falling back to picture image; it does not justify collapsing all image references to the picture table.

`ZCOLOR` values are semantic palette keys, not hex colors in this snapshot: `adjective`, `noun`, `people`, `phrases`, `place`, `questions and time`, `short words`, `thing`, `verb`; the picture table also includes `verb1`. Null, empty and literal `None` are distinct source values. AOT `itemColor` uses placement color when nonnull, otherwise picture color, otherwise empty, then applies the vocabulary word-type color mapper. Resolve these tokens through a theme palette; retain source tokens during import.

## Audio coverage

There are 2,786 distinct nonempty audioData values: 2,600 distinct `.mp3` references used by 31,200 placements, and 186 other strings used by 2,456 placements. None of those 2,600 MP3 basenames matches the one recording included in this backup; none matches the nine MP3 files in the supplied base-APK assets. These comparisons cover only copied artifacts, not every resource installed on the tablet. A resource recovery/import stage remains necessary.

AOT distinguishes custom speech text from file references via `AssetPathUtils.isAudioData`; its checks include recognized platform resource paths, temp/document paths, and string containment of `.mp3`, `.wav` or `.m4a` (not merely suffix matching). The classifier does not establish file existence. The inspected `AvazAudioPlayer.speak` file path uses DeviceFileSource and calls play without a visible awaited error-to-TTS fallback in that chain. The React design should model `caption-tts`, `custom-tts`, `file`, and `unresolved` explicitly; any missing-file fallback is a proposed product behavior, not proven original behavior. The engines report contains the authoritative native audio call-chain excerpts.

## Action and linked override limits

This snapshot's `ZACTION_TYPE` contains only null (36,928), empty string (24,988), and `none` (588); all `ZACTION_DATA` values are empty/null. Real jump/YouTube payloads cannot be sampled from these rows. AOT independently recovers `jumptopage` and `youtube` actions; use the engines report for payload fields. Do not confuse those actions with ZPOINTER folder links.

`ZPAGESETOVERRIDES` is empty, but AOT independently identifies composite model keys `(ZLINKED_PAGESET_ID,ZPAGESET_ID)` and child filters for `(linked ID IS NULL,parent ID)` or `(linked ID,parent ID)`. `VocabularyItem.isEnabled` (`vocabulary_item.dart:1307–1358`, `0x9fab30`) resolves nonnull override enablement first, then base enablement, then default 1; its final predicate is greater than zero. Coordinate precedence is likewise override → base → zero. This does not establish a universal merge order for every field. In particular, inspected image/color getters read their own placement/picture fallbacks. Preserve field-specific behavior rather than applying an invented global patch policy.

## Delivered contracts and evidence

- `decode_backup.py`: bounded offline decoder with command-line source/output paths, full CRC validation before writes, path checks and private atomic extraction.
- `decoding-evidence.json`: original successful decode provenance, hashes and validation counts; no key values.
- `audit_database.py`: repeatable read-only aggregate audit; no history, phrase or custom-label export.
- `populated-database-inventory.json`, `populated-database-schema.sql`, `populated-model-audit.json`: exact schema and sanitized aggregate evidence.
- `proposed-react-data-contract.ts`: explicitly proposed source/domain types and extra-property decoder, preserving raw fields, content coordinates, separate pointer/action models, link-context navigation and audio availability.

The source AOT references above refer to the matching installed binary (SHA-256 recorded in decoding evidence). They are annotated compiled-code reconstructions, not the original Dart repository. The contract remains a reconstruction design, not a claim of full behavior parity.
