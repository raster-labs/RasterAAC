# Avaz 8.0.4 native AOT mapping supplement

The installed ARM64 split provides enough Dart AOT metadata to recover named modules and inspect compiled control flow. This supplement upgrades selected earlier string-only findings to annotated assembly evidence. It is not the original Dart source and does not establish runtime timing, successful media playback, or acceptance on the tablet.

## Provenance and evidence handling

- Input: `outputs/tablet-inspection-2026-11-03/native-analysis/libapp.so`; SHA-256 `c8b409986aa1321c8e2a726900cdaa05c6270681d05f160ebfb7a3d8f91167dd`.
- Dart 3.11.1, Android ARM64, compressed pointers; snapshot hash `78da37fed6bf1489361a312568249f3f`.
- Local analyzer: [Blutter project](https://github.com/worawit/blutter), commit `4a60ac648bf448c5a7596437243bcd0b9376fdf0`; exact-version Dart runtime and analyzer built successfully on the Mac. Blutter emits annotated assembly and object metadata, rather than reconstructing original source expressions.
- Full outputs remain in a private task directory. The delivered files here contain allowlisted excerpts only. Each retains the originating `package:` path, original generated line number, and instruction address. The embedded backup key is redacted. `excerpt-index.json` maps each excerpt to its origin.
- The snapshot was loaded into a local analysis runtime. No Android process was attached, no device commands were used, and no app artifacts were uploaded.

## Exact vocabulary discriminators

See [vocabulary excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/01-vocabulary-discriminators.asm.txt:5), especially `VocabularyItem.itemType` at `0x718780` and `actionType` at `0x9ba134`.

| Stored/source value | Compiled interpretation | Dart enum index |
|---|---|---:|
| item type `D` | `CATEGORY` | 0 |
| item type `ROOT` | `ROOT_MORPH` | 2 |
| item type `MORPH` | `MORPH_FORM` | 3 |
| every other item type, including observed `T`, empty or unknown | `TEMPLATE` | 1 |
| action type `jumptopage` | `JUMPTO_PAGE` | 1 |
| action type `youtube` | `YOUTUBE` | 2 |
| every other action type | `NONE` | 0 |
| audio classified as file | `AUDIO_FILE` | 1 |
| audio not classified as file | `TTS` | 0 |

These enum indices are runtime metadata, not integer encodings of database columns. Preserve the raw source strings separately in a React importer. An unknown source type silently falls back to TEMPLATE in this compiled getter; a new implementation can flag it for review while retaining that compatibility mapping.

## Action payload wire formats

[Action serialization excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/02-action-wire-format.asm.txt:5) show that `toTextData` emits an empty string for an empty map; otherwise it surrounds encoded map JSON with `[` and `]`. The payload is a JSON **list containing an object**.

Jump fields are optional `identifier` (integer), `linkedPagesetId` (integer), and `tagName` (string). When any fields are present, the serializer adds `actionType: "jumptopage"`. Synthetic example:

```json
[{"identifier":123,"tagName":"Drinks","linkedPagesetId":456,"actionType":"jumptopage"}]
```

YouTube fields are `videoId`, `startTime`, `endTime`, and `maxTime`. Durations are converted to strings by `durationString`, which constructs colon-separated hour, minute, and second values. The inner JSON discriminator is **`actionType: "youtubeVideo"`**, whereas the outer vocabulary action-type string is **`youtube`**. Do not conflate the two. The formatter does not add two-digit padding; preserve raw duration strings when importing. No populated YouTube or jump payload was available in the decoded backup for a data-level round trip.

## Audio source selection and classification

[Card speech excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/03-card-ui-activation.asm.txt:5) and [audio excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/05-audio-routing.asm.txt:5) establish two separate decisions:

1. `VocabularyItem.hasAudioData` is only a non-null/non-empty check. `speakItem` chooses `audioData` if present, otherwise `tagName`. The audio getter reads `PagesetItem.extraPropsObjs.audioData`.
2. `AudioProvider` classifies the chosen string with `AssetPathUtils.isAudioData` before choosing file playback or TTS. Thus nonempty `audioData` can mean a custom pronunciation/text override; it does not necessarily mean a recording.

The classifier returns true for any of these conditions:

- Recognized user asset: after `trim().toLowerCase()`, starts with `custom_images` or `custom_audio`, or is an absolute path longer than one character.
- Contains the application vocabulary asset path joined with `audio`.
- Contains the configured temporary-directory or documents-directory path.
- Contains the literal substring `.mp3`, `.wav`, or `.m4a`.

These are `String.contains` checks, **not extension suffix checks**. This was resolved from the loaded snapshot's dispatch table for both one-byte and two-byte strings; see [targeted dispatch audit](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/07-dispatch-table-audit.txt:1). The extension/path substring checks operate on the supplied string; the trim/lowercase step belongs specifically to user-asset recognition. The classifier performs no file existence check.

`getAudioPath` returns an absolute path unchanged. A relative custom asset resolves under `documentsDirPath / appSpecificUserDataAssetPath`; another relative audio reference resolves under `documentsDirPath / avazAudioAssetPath`. The file branch also passes through `changeAudioPathBasedOnLanguageAndGender`.

The TTS branch preprocesses numeric patterns, consults a pronunciation override, applies text preprocessing, and invokes the selected TTS service. The native bundle contains system and named vendor adapters; their presence does not grant the web implementation their voices or establish identical browser speech behavior.

The public `AudioProvider.speak` path first awaits stopping the current audio when speech is permitted, then invokes the selected provider. `stopSpeaking` clears the queue and stops the active TTS/file provider. The file wrapper calls `AudioPlayer.play(DeviceFileSource(...))` without awaiting the play future. The audited classifier/routing/player wrapper contains no file-existence fallback to caption TTS and no local playback-error catch. This is bounded negative evidence about those functions, not a claim that all lower-level plugin errors are unhandled. Provider future completion therefore must not be treated as audible completion. Separate completion callbacks advance a queued utterance or notify the registered listener.

**React requirement:** import an explicit media union (`ttsText` versus `audioFile`), retain the raw `audioData`, and resolve asset references in a separate service. Distinguish `missing`, `available`, `playing`, `completed`, and `failed`. A caption-TTS fallback on missing/failed media is a proposed product behavior requiring a visible setting or documented policy; it is not recovered Avaz behavior. Keep browser speech and recorded-media playback behind one cancellation/queue interface.

## Card activation: recovered invocation order

[UI activation excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/03-card-ui-activation.asm.txt:5) and [grid/message-box excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/04-grid-messagebox-routing.asm.txt:5) disprove a universal “append, then speak, then jump” chain.

For the simple `combinedOnTap` variant (`0x9c4648`), the function invokes `instantOnTapActions` and then `postAnimationActions`. It does not await either future. Within the ordinary TEMPLATE/CATEGORY immediate branch, `speak()` is called at `0x9be8d4`; only afterward is `AddVocabItemToMessageBox` created and sent with `Bloc.add` at `0x9be964`. Post-animation routing separately constructs and enqueues `GridItemTapped` (`0x9bd720` in the ordinary branch). These are invocation/enqueue facts, not proof that audio begins before the sentence renders or that either finishes before navigation.

The media variant `combinedOnTapWithPLayer` invokes the immediate phase, then awaits `checkAndPlayMidAnimationPlayer`, then invokes the post-animation phase. Its awaited boundary is media-specific. It does not make ordinary card navigation wait for TTS completion.

### Speech gates

`PictureItemUIState.speak`:

- Suppresses card speech in EDIT mode.
- Suppresses card speech for a YOUTUBE action when connectivity reports connected.
- `SPEAK_EVERYTHING` (index 0) invokes card speech in the eligible branch.
- `SPEAK_ONLY_WORDS` (index 1) invokes card speech only for a TEMPLATE item.
- `SPEAK_ONLY_MESSAGE_BOX` (index 2) suppresses this card-speech call.

These are speech-policy gates; they do not change the vocabulary item type or decide sentence composition.

### Sentence composition

`MessageBoxBloc._mapAddVocabItemEventToState` (`0xb45004`) first removes the overlay, then returns without adding a token for EDIT mode or CATEGORY items. Therefore an eligible folder tap may speak the folder label under Speak Everything, but does not add that folder to the sentence bar through this handler.

For accepted vocabulary items, the handler builds the message token from the identifier, resolved image, tag/caption, optional audio data, part of speech, and morphology overrides; it invokes `addItemToMessageBox`, creates a new `MessageBoxModel`, then emits `CurrentMessageBoxState`. The MORPH_FORM branch in the UI instead dispatches `UpdateMorphology`. Popup/in-place morphology and search-path modes have separate branches and should be represented explicitly in the React state machine.

### Grid routing and action precedence

`GridItemTapped` routes EDIT single taps to `_mapGridTappedToGridStateForEditMode`; a double-tap flag routes through the normal handler. The edit handler toggles selection and emits `CurrentPictureGrid`, with a folder double-tap instruction/warning path. The UI's `onDoubleTap` sets that flag. Do not use a communication tap reducer for ordinary editor selection.

For an eligible CATEGORY in `_mapGridItemTappedToGridState`, the compiled branch resolves the destination, pushes a `PathItem`, awaits `_getGridModelFromVocabulary`, and emits the new grid. Linked item/pointer context is carried through this path. This is an in-Flutter grid transition, not a new Android Activity.

In the ordinary non-category branch without in-place grammar handling:

1. Call `performActionsForVocabularyItem` (`0xcb282c`).
2. That helper handles only JUMPTO_PAGE with a non-null parsed `identifier`: create `JumpToPage`, enqueue it, return true. NONE, YOUTUBE, and a jump missing its identifier return false in this helper.
3. A handled jump skips automatic home/back routing. Otherwise, automatic Home has priority; if it is off, folder `autoBack` plus path depth greater than one can enqueue Back.
4. The handler can still emit current grid state after enqueueing the navigation event. An enqueue is not a completed navigation.

`_mapJumpToPage` awaits `getItemFromVocabulary(identifier, linkedPagesetId)`. If lookup returns null, it exits. Otherwise it builds/pushes the path item, awaits a grid rebuild, and emits `CurrentPictureGrid`. A non-null identifier therefore suppresses auto-return even if the later target lookup fails. Validate link targets during React import/edit rather than assuming syntactic action presence guarantees a valid destination.

No audited activation function waits for a TTS completion callback before dispatching the ordinary page jump. No result here proves that a word tap automatically reorders card locations. Slot position/layout and optional gap compaction remain separate data/layout concerns.

## Prediction: stronger evidence than string presence

[Prediction excerpts](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/08-prediction-queries.asm.txt:5) establish the following compiled query families:

- Current word completion queries `ZWORDDATA` where `ZWORD LIKE '<prefix>%'`, orders by `ZFREQUENCY DESC`, and requests at most 20 candidates.
- Phonetic completion obtains a Metaphone value, queries `ZMETA1 LIKE '<code>%'`, and applies the same frequency ordering and 20-candidate limit.
- Next-word/multigram lookup uses `SELECT ZPARENT, ZFREQUENCY, ZPREDICTION from ZPREDICTIONDICT where ZPARENT=? order by ZFREQUENCY desc limit 20`.
- `MetaphoneHelper` binds `initWithString` and `getMetaph` from `libmetaphone3.so`.

The higher-level `PredictionData.getPrediction` has branches for word-data completion, vocabulary completion, phonetic matching, and next-word predictions. This supplement does not claim a fully reconstructed cross-source ranking/deduplication algorithm or equate the 20 database candidates with the number of displayed buttons. Keep candidate generation and presentation/ranking as separate React responsibilities. Prefer parameterized queries in a new importer/runtime even where the compiled source constructs SQL fragments.

## Backup interoperability corroboration

[Redacted backup callsites](/Users/pushparaj/projects/avaz_decompiled/outputs/backup-decoding-2026-11-03/native-aot/06-backup-callsite-redacted.asm.txt:5) show that `FlutterZipArchive.zip` assigns a static embedded literal to the channel argument `password`; replacement restore for `.avt`/`.avrt` and append-folder restore pass the same literal into `FlutterZipArchive.unzip`. `unzip` maps its third argument to the platform channel's `password` key. The decoded backup's independently CRC-validated key matches that literal at binary offset 2,179,446 (length 19). The value is intentionally absent from this supplement.

This proves the decoder's source association beyond a chance ZIP header match. All-entry CRC and JSON validation, archive contents, populated database findings, and private decoded-file locations are documented by the companion backup audit. Do not put the legacy embedded key into a new web bundle; a local import adapter can consume the authorized decoded export instead.

## Proposed React dependency and event graph

Solid arrows below show the recovered responsibility boundaries. The React names are proposed equivalents; they are not original Avaz classes.

```mermaid
flowchart TD
  Input[Pointer / keyboard / access activation] --> Mode{Communicate or edit?}
  Mode -->|Edit single tap| Editor[Editor selection reducer]
  Mode -->|Communicate; edit double tap is a separate route| Activate[Activation controller]
  Activate --> SpeechPolicy[Speech policy]
  SpeechPolicy --> Source[caption or audioData]
  Source --> Resolver[Media classifier and resolver]
  Resolver --> TTS[TTS adapter]
  Resolver --> File[Recorded audio adapter]
  Activate --> Compose[Message reducer]
  Compose --> Category{CATEGORY or EDIT?}
  Category -->|Yes| NoToken[No sentence append]
  Category -->|No| Tokens[Sentence tokens / morphology]
  Activate --> GridEvent[GridItemTapped dispatch]
  GridEvent --> Folder{CATEGORY?}
  Folder -->|Yes| Path[Path stack and linked context]
  Folder -->|No| Grammar[Grammar / morphology policy]
  Grammar --> Action{Configured jump identifier?}
  Action -->|identifier present| Jump[JumpToPage dispatch]
  Action -->|No| Return[Auto Home then Auto Back policy]
  Jump --> Lookup[Lookup target; may be missing]
  Lookup --> Path
  Return --> Path
  Path --> Board[Load board; preserve slot layout]
  Tokens --> Prediction[Prediction candidates and ranking]
  Prediction --> WordDB[Word / phonetic / multigram data]
```

A React implementation can make state updates deterministic while preserving these responsibilities: enqueue speech without blocking navigation, commit permitted sentence changes, resolve the explicit action before automatic return, and rebuild only the destination board state. This is a recommended implementation contract, not a claim that Avaz uses one transactional reducer or that its asynchronous completion order has been measured.

## Remaining qualification boundaries

The main unresolved areas are full prediction merge/ranking, all morphology/search/media-animation variants, playback error handling beneath the audited wrapper, timing/races under repeated taps, and runtime behavior of settings absent from the sampled backup. The companion model/settings analysis covers source schema and preference mapping. These limits do not prevent a React architecture or importer contract, but they should remain explicit in parity acceptance tests.
