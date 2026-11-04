# Frozen panel: independent source review

4 November 2026. Read-only review of generated AOT assembly under `/private/tmp/avaz-aot-tools/results/avaz/asm`. The paths and line numbers below identify annotated compiled output, not recovered Dart source. No private vocabulary or communication history was inspected. This establishes source rules; it does not independently qualify the new implementation or physical tablet behavior.

| Rule | Evidence relative to the AOT assembly root |
|---|---|
| Frozen entries reference existing vocabulary placements and are grouped by grid preset. They do not create duplicate cards or replace the placement's parent. | `avaz_vocabulary/src/data/vocabulary/vocabulary_data.dart:7272–7542`; `avaz_vocabulary/src/model/vocabulary/frozenpanel_item.dart:10–819` |
| Global `frozen_panel` controls visibility. A populated preset is also required. The getter's absent-value fallback is true; that is not evidence that every vocabulary supplies a panel. | `avaz_settings/src/data/settings/picture_settings_data.dart:788–840`; `avaz_vocabulary/src/data/vocabulary/vocabulary_data.dart:4549–4627` |
| Native display is a bottom strip after the main grid, with a horizontal GridView and NeverScrollableScrollPhysics. Its height is one normal display row. | `avaz_pictures_grid/src/ui/picture_grid/picture_grid_ui.dart:233–517`, `:518–769`; `avaz_pictures_grid/src/utils/picture_grid_utils.dart:720–771` |
| The strip sorts referenced vocabulary items by row index, then assigns contiguous indices. Its generic comparator supports overrides, but frozen cache construction loads a null linked context, so the base placement row controls the strip. The frozen-table coordinates do not control this render path. Equal-row tie behavior is not independently established. | `avaz_pictures_grid/src/bloc/picture_grid/picture_grid_bloc.dart:3605–3839`, `:3905–4024`; null-context trace below |
| Disabled/hidden frozen cards retain their assigned slot, rendered as an empty item in communication mode. Filtering them before indexing would move subsequent slots. | Frozen map construction above; `avaz_pictures_grid/src/ui/picture_grid/picture_item_ui.dart:54–140` |
| While enabled, frozen placement IDs are removed from the current folder's child map. Disabling returns those items to their original parent positions. Their placement records are retained. | `avaz_pictures_grid/src/bloc/picture_grid/picture_grid_bloc.dart:2331–2468` |
| Frozen cards use the same PictureItemUI speech/action path. Frozen categories carry a FROZEN path marker; linked context is the resolved parent ID of the path item immediately before the first frozen marker. | `avaz_pictures_grid/src/bloc/picture_grid/picture_grid_bloc.dart:3771–3818`, `:18493–18728`; `avaz_pictures_grid/src/model/picture_grid_model.dart:2801–2855`, `:3384–3552`; object pool `pp.txt:18274–18278` identifies the enum |
| A different folder grid-size override cancels the reserved geometry in VocabularyData.getGridConfiguration. The active frozen set itself is selected from the picture-per-screen setting, so this exception must not be simplified into an invented cross-preset copy. | `avaz_vocabulary/src/data/vocabulary/vocabulary_data.dart:4319–4348`; `avaz_pictures_grid/src/bloc/picture_grid/picture_grid_bloc.dart:3605–3706` |

## Geometry and coordinate caveat

The native grid configuration is axis-relative. For a 40-position preset, the base pair is `(5,8)`. With a frozen panel, `getGridConfiguration` returns `(field_7=8, field_f=4)` for horizontal scrolling and `(field_7=4, field_f=8)` for vertical scrolling. Both render a main area of four display rows by eight columns plus the bottom strip. The object pool at `pp.txt:4048–4058` identifies the Axis constants. Relevant arithmetic is in `vocabulary_data.dart:3690–3743`, `:4347–4548`; display constraints are in `picture_grid_utils.dart:772–856`.

Do not apply the native migration threshold to web row-major coordinates without translating the axis convention. The native migration compares effective `ZCOLUMN_INDEX` with configuration `field_f`: threshold 4 for horizontal preset 40, and threshold 8 for vertical preset 40. A web layout adaptation must be explicit rather than presented as byte-for-byte native coordinate parity.

The differing-folder-preset exception above cancels reserved configuration dimensions, but the inspected UI visibility branch only checks the enabled flag and nonempty frozen map. Hiding the entire strip for a different folder override would therefore be a web adaptation, not an established native visibility rule.

## Frozen folder navigation

`PathData.currentLinkId` reads `PathItem.field_7`; `getCurrentParentId` reads `field_13`. In contrast, `linkIdForFrozenItem` takes the path prefix before its first FROZEN item and returns that prefix's final **field_13**, the resolved parent ID. It does not reuse that item's linked-context value. If there is no previous frozen marker, the prefix is the full current path.

For a frozen folder tap, the native handler creates a path item with destination `pointer ?? placement.id`, the tapped card's derived `tagName`, the computed origin-parent context, and type FROZEN. `pushToPath` truncates an existing frozen branch before adding the new one (`picture_grid_model.dart:2859–3060`). Consequently, tapping a second frozen folder after navigating inside the first replaces that branch; Back returns to the original nonfrozen path. Pinned pointer folders still use this origin-parent context rather than substituting their own pointer-source ID.

The strip itself does **not** acquire that origin context. `readAllFrozenItems` calls `getItemFromVocabulary` with its third argument explicitly null (`vocabulary_data.dart:7430–7436`). That function bypasses `getPagesetOverrideItem` when the third argument is null (`:617–657`) and stores the null override in `VocabularyItem.field_f` (`:683–688`). The cached-item refresh does the same (`:12566–12570`). `getFrozenItems` merely returns the cached preset map (`:797–850`), and `getFrozenItemMap` adds no route context. Therefore strip visibility and ordering use base properties; the resolved origin context governs the destination folder's children after a frozen folder is opened. The comparator's override fallback alone must not be used to infer route-specific strip visibility.

## Enable, disable and editing

Enabling walks all structural roots. `enableFrozenPanel` obtains the preset's frozen set and invokes `_getFrozenPanelItemsToMove`; it later persists changed PagesetItem records. The traversal batches parents, groups children by parent, sorts effective row then column, obtains the forced frozen geometry, and identifies only children whose effective column is outside the reduced bound. It tracks the existing maximum row/column and appends those overflow cards after that maximum, wrapping at the reduced bound. Frozen IDs are skipped. In-range positions and gaps remain unchanged. Category children are traversed; updated items retain identity, parent, picture, spans and other properties.

Evidence: `vocabulary_data.dart:10056–10398`, `:10399–11817`; especially `:10852–10864` (forced geometry), `:11204–11208` (overflow test), `:11388–11406` (skip and next position), `:11585–11658` (replacement placement), `:11727–11738` (category traversal). The Settings branch invokes this work only when the requested value is true: `avaz_settings/src/bloc/settings_bloc.dart:29193–29438`. Disabling does not reverse earlier migration or compact gaps.

`updateFrozenPanelItemIfExist` refreshes existing cached references after editing the underlying card; it does not create a second copy (`vocabulary_data.dart:12366–12645`). No add-pin, remove-pin, or clear-panel authoring operation was recovered in the bounded query/model/menu trace. Web pin/unpin/clear controls therefore require an explicit web design contract, including undo/recovery and preservation of the underlying cards. This is distinct from the native global enable/disable behavior.

## Independent implementation review

Reviewed the domain normalization/authoring/migration code, App integration, arrangement and FrozenPanel rendering. The source backup previously sampled contains no frozen rows; the committed browser fixtures are explicitly synthetic and source-derived. No private device vocabulary, media or history was used in browser artifacts.

`tests/frozen-panel.spec.ts` has seven scenarios, each exercised successfully against the current development UI at `http://127.0.0.1:5188` in desktop Chromium and iPad Pro 11 Chromium emulation:

- Raw frozen memberships, hidden holes, bottom-strip geometry, reduced main page rows, stable pin slots, sentence retention, linked-origin override inheritance and replacement of an existing frozen navigation branch.
- Freeze, hide/show, unfreeze, Undo, original-position restoration and reload.
- Global toggle and preset switching, followed by removing every membership; immutable source rows do not resurrect removed pins after reload.
- Gender-caption editing preserves the stored base label.
- Mixed frozen and ordinary selection in a linked folder applies global pin visibility and occurrence-specific ordinary visibility separately.
- Checksum-valid malformed normalized reference is rejected before replacing the active profile.
- Imported structural-root pin can be edited and removed while preserving the underlying folder.

Execution receipts are separate: the initial five scenarios passed 10/10 in `.local/test-results/frozen-review-rerun`; the mixed-selection extension passed 2/2 in `frozen-mixed-review`; the root-pin extension passed 2/2 in `frozen-root-review`. The initial run retained under `frozen-review` had test-harness failures caused by an accessible name containing its hint and a selection-clear commit race, and was interrupted after those corrections. Do not present the bounded runs as one uninterrupted run. Speech was mocked only to complete callbacks; these results do not establish audible or physical tablet acceptance.

Review findings fixed by the implementers: editing a derived frozen caption could overwrite the base label; mixed linked/frozen edits needed separate scopes; and an imported root pin crashed its manager edit route and could not be removed. The browser scenarios above verify those fixes. Native axis migration remains opt-in; row-major coordinate retention, stable equal-row ties, suppression for differing folder presets, and pin authoring are documented web adaptations rather than complete native parity. No current blocking frozen UI defect remains from this bounded review.

At the integration owner's request, this reviewer authored `apps/web/src/runtime/frozen-navigation.ts`, its three focused tests, the `Location.frozen` type field, the browser spec above and its Playwright registration. The navigation agent independently checked the source-derived prefix/origin/branch replacement behavior and ran the helper's three tests successfully; no blocking helper defect was found. This reviewer remains independent of the frozen domain implementation, React UI and identity lifecycle API. Source trace and author test success must not be conflated with independent acceptance.
