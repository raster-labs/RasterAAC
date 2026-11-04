# Frozen panels: implementation boundary

Implemented 2026-11-04. The original APK/AOT files and private backup remain read-only evidence. No original vocabulary or media is included in the application.

## Recovered behavior

`FrozenPanelItem` preserves independent `ZID`, placement `ZPAGESET_ID` and preset `ZGRID_SIZE`; the source model resolves the existing placement rather than duplicating its picture or changing its parent. Every source row, including unconsumed geometry and unknown properties, remains in `raw`. See `frozenpanel_item.dart` at AOT address `0xaa7c58`, `frozenpage_query_utils.dart` at `0xaa73a8`, and `docs/FROZEN-SOURCE-REVIEW.md` for bounded source line references.

The exact visibility setting is `frozen_panel`; its getter defaults to true when absent (`picture_settings_data.dart:788–840`, `0xbc0054`). A nonempty preset membership and enabled setting activate the original panel. Disabling the panel does not undo earlier coordinate migration or delete memberships. Original pinned cards keep their saved parent/position and are excluded from the main child map while the panel is active.

Original slot ordering compares row only and retains disabled cards as empty slots (`picture_grid_bloc.dart:3605–4024`, `picture_item_ui.dart:54–140`). Although its generic comparator supports overrides, the frozen cache resolves placements with a null link context (`vocabulary_data.dart:7430–7436`, refresh at `12564–12567`); the strip therefore uses base properties, not the current route's overrides. The normalized helper returns hidden entries by default and deduplicates repeated placement references. Stable source/insertion order for equal rows is a web tie rule; original equal-row stability is not established. Frozen-folder navigation separately establishes the context for subsequent children.

The original enable path traverses category descendants, collects nonfrozen items beyond an axis-relative column threshold, and appends them after the existing lexicographic maximum. In-range gaps remain. Frozen and overflowing anchors participate in the maximum; frozen cards are skipped when moving. Effective override coordinates precede base coordinates (`vocabulary_data.dart:10399–11817`). Source evidence does not establish original user-facing add/remove-pin authoring controls.

## Normalized API and deliberate web choices

`Board.frozenPanels?: FrozenPanelItem[]` is optional for older backups. Absence derives membership from archived source rows; an explicit empty array remains authoritative after clear/unfreeze and cannot revive old pins. New imports materialize this field. Missing/cross-preset source references remain archived with `UNRESOLVED_FROZEN_REFERENCE` diagnostics and are inactive. Malformed normalized references fail validation before persistence.

- `frozenPanelItems`, `frozenPanelCards`, `materializeFrozenPanels`: read/materialize preset-specific membership.
- `frozenGridConfiguration`: returns `enabled`, `supported`, `active`, `rows`, `columns`, `panelRows`, `panelColumns`, `frozenCapacity`, native axis-relative counts and an optional suppression reason.
- `freezeCards`, `unfreezeCards`: immutable web authoring. Only explicit `acrossPresets: true` uses available unambiguous `levelId` variants; no card copies or missing variants are invented. Structural roots cannot be authored as new pins, but imported root memberships remain removable without discarding their source evidence.
- `setFrozenPanelEnabled`, `migrateFrozenPanels`: immutable visibility/migration operations. Save their result through the existing revision-checked repository as one transaction; stale revisions and invalid results leave stored profiles unchanged.

The web model uses row-major visual coordinates. Preset 40 therefore renders a 4-by-8 main viewport and one 8-slot bottom row. Ordinary saved coordinates stay unchanged; the reduced viewport changes pagination. The default `coordinateSpace: 'web-row-major'` must be used by the React application.

Native configuration fields are axis-relative: horizontal preset 40 has native counts `(8,4)`, vertical `(4,8)`, both visually a 4-by-8 main area. Explicit `coordinateSpace: 'native-axis'` implements the recovered append threshold for callers knowingly supplying that coordinate interpretation. It is **not a claim of complete native migration parity**: effective linked changes are preserved in their scoped override rows, spanning cards reserve their extents safely, and unavailable/impossible coordinates reject rather than risking loss. These are web adaptations. The immutable source archive is unchanged.

One-row presets suppress the panel to keep communication space. A folder with a different grid-size override also suppresses it completely and retains its placement preset's rows/columns so existing card columns cannot disappear. `displayGrid` reports the preserved source override intent, not an implemented alternate paging scheme. These are explicit web rules: the original different-grid branch clearly cancels reserved geometry, but its panel visibility branch may still activate. Pin authoring, cross-preset selection, overflow management, and these suppression policies require web acceptance rather than being presented as recovered original controls.

## Backup and folder transfer

Full profile backup preserves normalized pins, original rows, settings and all unknown properties. Folder export includes memberships only for placements already in the selected folder's required link/jump dependency closure; it does not pull unrelated global content or the complete private raw archive into a small export. Append remaps pin and placement identities, preserves each selected row's raw evidence, and retains the target's global visibility preference. Delete helpers must materialize then prune memberships for removed placements; copy does not implicitly freeze new copies.

## Evidence and validation

Nine synthetic frozen test groups cover hidden holes and duplicate references, orphan diagnostics, removable imported root memberships, geometry/suppression, cross-preset ambiguity, append migration and scoped overrides/spans, lossless backup/folder transfer, valid-checksum malformed imports, atomic saves and stale-revision rejection. The domain suite passed 32/32 tests and TypeScript checking. The independent frozen-navigation helper review passed its three tests against the recovered origin-parent/prefix rule; root owns App integration acceptance.

Read-only compatibility import and native-web-backup round trip retained 62,504 placements, 4,502 pictures, 41 settings, 28 phrases, five phrase folders, and identical raw data. The named source snapshot has zero frozen rows; synthetic cases therefore cover populated frozen tables. This establishes neither native-device behavior nor original authoring parity. UI, physical touch/audio, other browser engines and integrated acceptance are separate evidence.
