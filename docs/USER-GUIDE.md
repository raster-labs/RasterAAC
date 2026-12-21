# Raster Voice — AAC · Speech & Communication

Open **https://172.17.2.146:9443/** on the local network (browser-local AAC; complete one-time certificate setup at **http://172.17.2.146:9089/**) or **http://localhost:8089** on the hosting computer (local full stack with optional passkey accounts). Use the same browser and origin each time: browser profiles and different hostnames have separate local vocabularies. The application works locally without signing in. An account is needed only for online sharing and cloud storage.

## Start and communicate

Raster Voice by Raster supports everyday augmentative and alternative communication (AAC) and speech therapy practice. Create a named profile and choose a grid size. The English starter uses original example vocabulary and emoji. Select a folder to find words, then tap words to build a message. **Speak** plays the sentence; **Stop** interrupts playback. Home, Back and switching between Pictures and Keyboard retain the message. The separate undo-word and clear controls change the sentence.

Choose a device voice in **Settings → Speech**. Browser and device support determine the available voices and whether they work offline. A missing imported recording produces a notice and speaks its caption. The **Mistake** button announces a correction without removing the sentence.

Keyboard suggestions come from the current vocabulary, saved phrases and opted-in local history. They follow the cursor and can show the matching card image. Select the keyboard layout in **Settings → Prediction**. Hold a key, or focus it and press Arrow Down, to see available alternative characters.

## Edit words and layout

Choose **Edit board**. A single tap selects a card; **Edit selected** opens its properties. Double-click a folder to enter it. Add cards, record audio, attach/crop a picture, configure page jumps, or save word and caption forms. Closing an unsaved card discards its edits. Use **Undo** for the most recent saved editor change.

Hidden cards keep their positions. **Remove gaps** and **Alphabetize** deliberately rewrite positions after confirmation. A folder's **Alphabetical words** display setting instead derives word positions while reserving folder slots; the underlying coordinates remain saved. Editing shows those stored coordinates, and the alphabetical display resumes when editing ends. Very large or unusually spanned folders can exceed the display budget; a notice then explains that stored positions are being shown.

Linked-folder views support position and visibility overrides. Use **Edit original folder** before changing a linked card's caption, media or actions. Caption-form preferences apply to adjective/phrase category colours and remain separate from voice selection.

## Save phrases and books

Open **My phrases** to create, rename or duplicate phrase folders. Move/copy selected phrases, edit their text, or delete a folder while keeping its phrases. The preferred save folder controls where the sentence-strip heart button saves a phrase. Phrase changes have a revision-guarded Undo; it becomes unavailable after an unrelated profile change.

**Communication book** saves named folder selections and prints them through the browser. The browser's print dialog can save a PDF. Physical print output still needs device-specific checking.

## Import, backup and recovery

Open **Your communication library → Import & backup**. A native `.aac.json` backup includes the vocabulary and its stored media. Keep a private exported copy outside the browser: clearing site data or browser eviction can remove local profiles. Available recovery revisions appear in the library's storage tools.

Import a decoded Android AAC SQLite database with its settings, or inspect an Android AAC backup (`.avrt`) using its password. Archive inspection runs in a cancellable local worker and saves nothing until **Import as new profile**. Passwords are not recovered or supplied by this application. Supported AVRT files use traditional ZIP encryption or no encryption, stored/DEFLATE entries, at most 128 MiB compressed/expanded and a 64 MiB database. Unsupported attachments/formats are rejected; missing stock assets remain visibly unresolved.

Bulk resource import previews exact image/audio path matches. Choose root-folder removal explicitly when needed. Files are not guessed by basename. Confirm the selected matches to save their media and bindings atomically.

## Accounts and shared devices

**Account & cloud** uses the local Keycloak passkey service. Operator-assisted synthetic enrollment and stack commands are documented in [container operations](../infra/README.md); real-user enrollment/recovery is not yet qualified. Cloud upload/download is explicit. Conflicting revisions require a deliberate choice, and download creates a separate local copy. Communication history has its own upload opt-in.

The local caregiver passphrase prevents accidental settings/editor changes. It does not protect data from the owner of an unlocked device. Server roles protect online profiles; disconnected local copies cannot be remotely retracted. Keep backups and this browser profile private on shared devices.

For current supported behavior and unresolved original-app requirements, see [implementation status](IMPLEMENTATION.md) and [qualification evidence](QUALIFICATION.md).

## Frozen cards

Choose **Edit board**, select a word or folder, then **Freeze selected**. It moves into a fixed bottom row for the current picture preset. The original folder position is preserved; **Unfreeze selected** restores that position. **Manage frozen cards** lists all saved pins, including imported entries beyond the visible row. Hidden pins keep their blank slot. Change the picture preset in Settings to manage another preset.

In **Settings → Display**, **Show frozen panel** hides or shows the saved row without deleting its cards. Frozen folders remember where you entered them. Choosing another frozen folder replaces the earlier frozen branch; **Back** returns to the starting folder. Your sentence stays intact. Presets with only one row have no frozen strip.

## Account and shared access

Caregiver accounts are invitation-only. An account operator supplies the initial enrollment invitation. Register a passkey, then open **Account & cloud**. Local communication works independently of sign-in.

In **Account**, give your sharing code to a profile owner. The owner creates an invitation under **Sharing**; accept it in your Account tab before downloading a separate local copy. Owners can change existing members' roles or revoke cloud access. Revocation does not erase downloaded local copies.

The primary owner can request ownership transfer to an existing member. The recipient has 15 minutes to accept with a fresh passkey confirmation; the former primary owner becomes a caregiver.

Use **Account** to add a second passkey, inspect application sessions, revoke sessions, or sign out everywhere. Passkey removal requires a remaining passkey, signs out application sessions immediately, and then completes through the identity service. Account changes may require **Confirm passkey again**. If every passkey is lost, contact the designated account operator; there is no automatic email-only recovery.
