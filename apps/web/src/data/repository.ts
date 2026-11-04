import { currentMediaReferences } from '../runtime/cloud-media';
import { type Board, type ProfileSummary, type WebBackup, type BackupMedia, DataValidationError, MAX_MEDIA_BYTES, MAX_BACKUP_BYTES, MEDIA_MIME_TYPES,
  validateBoard, validateBackupMedia, encodeBase64, decodeBase64, exportBackup, sha256, newId, createFolderPack, folderClosure, folderPackEntry, appendFolderPack } from '@avaz/domain';
import { type ResourceBatch, MAX_RESOURCE_BYTES, MAX_RESOURCE_FILES, normalizeResourcePath, validateResourceBlob } from './resource-import';

const DATABASE_NAME = 'aac-local-v1';
const DATABASE_VERSION = 1;
export class RevisionConflictError extends Error {
  constructor(readonly expected: number, readonly actual: number) {
    super('This profile changed in another window. Reload it before saving to avoid overwriting changes.'); this.name = 'RevisionConflictError';
  }
}
export interface MediaRecord { id: string; profileId: string; blob: Blob; sha256: string; size: number; mime: string; createdAt: string }
export interface RepositoryOptions { databaseName?: string; indexedDB?: IDBFactory }
export interface RecoveryPreview { profileId: string; snapshotRevision: number; currentRevision: number; snapshotHash: string; board: Board; mediaCount: number; mediaBytes: number }
interface SnapshotGuard { profileId: string; revision: number; snapshotRevision: number; serialized: string }
export function createRepository(options: RepositoryOptions = {}) {
  let connection: Promise<IDBDatabase> | undefined;
  const factory = () => options.indexedDB ?? globalThis.indexedDB;
  const listeners = new Set<(profileId: string) => void>();
  let channel: BroadcastChannel | undefined;
  function notify(id: string) { for (const listener of listeners) listener(id); channel?.postMessage(id); }
  function open(): Promise<IDBDatabase> {
    if (!factory()) return Promise.reject(new Error('This browser does not provide IndexedDB storage.'));
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const request = factory().open(options.databaseName ?? DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('profiles', { keyPath: 'id' });
        const snapshots = db.createObjectStore('snapshots', { keyPath: ['profileId', 'revision'] }); snapshots.createIndex('profileId', 'profileId');
        const media = db.createObjectStore('media', { keyPath: ['profileId', 'id'] }); media.createIndex('profileId', 'profileId');
      };
      request.onerror = () => { connection = undefined; reject(request.error); };
      request.onblocked = () => { connection = undefined; reject(new Error('Storage upgrade is blocked by another open AAC window. Close it and retry.')); };
      request.onsuccess = () => {
        const db = request.result; db.onversionchange = () => { db.close(); connection = undefined; }; resolve(db);
      };
    });
    return connection;
  }
  async function loadProfile(id: string): Promise<Board | undefined> {
    const db = await open(); return new Promise((resolve, reject) => {
      const request = db.transaction('profiles', 'readonly').objectStore('profiles').get(id);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  }
  async function listProfiles(): Promise<ProfileSummary[]> {
    const db = await open(); return new Promise((resolve, reject) => {
      const results: ProfileSummary[] = [];
      const request = db.transaction('profiles', 'readonly').objectStore('profiles').openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); return; }
        const { id, name, language, grid, revision, updatedAt, source } = cursor.value as Board;
        results.push({ id, name, language, grid, revision, updatedAt, source }); cursor.continue();
      }; request.onerror = () => reject(request.error);
    });
  }
  async function commit(board: Board, expectedRevision: number, media: MediaRecord[] = [], signal?: AbortSignal, guard?: SnapshotGuard): Promise<Board> {
    if (signal?.aborted) throw new DOMException('Import canceled', 'AbortError');
    validateBoard(board);
    const snapshot = structuredClone(board);
    const db = await open();
    if (signal?.aborted) throw new DOMException('Import canceled', 'AbortError');
    return new Promise((resolve, reject) => {
      let failure: Error | null = null; let saved: Board;
      const transaction = db.transaction(['profiles', 'snapshots', 'media'], 'readwrite');
      const cancel = () => { failure = new DOMException('Import canceled', 'AbortError'); transaction.abort(); };
      signal?.addEventListener('abort', cancel, { once: true });
      const profiles = transaction.objectStore('profiles');
      const request = profiles.get(snapshot.id);
      request.onsuccess = () => {
        const current = request.result as Board | undefined;
        const actual = current?.revision ?? 0;
        if (actual !== expectedRevision) { failure = new RevisionConflictError(expectedRevision, actual); transaction.abort(); return; }
        const write = () => {
        saved = { ...snapshot, revision: actual + 1, updatedAt: new Date().toISOString() };
        profiles.put(saved);
        const previous = transaction.objectStore('snapshots');
        if (current) previous.put({ profileId: current.id, revision: current.revision, board: current });
        // Retain the previous two committed states; current revision is stored separately.
        const old = previous.index('profileId').openCursor(IDBKeyRange.only(snapshot.id));
        old.onsuccess = () => { const cursor = old.result; if (cursor) { if (cursor.value.revision < actual - 1) cursor.delete(); cursor.continue(); } };
        for (const item of media) {
          const store = transaction.objectStore('media'); const lookup = store.get([item.profileId, item.id]);
          lookup.onsuccess = () => {
            if (lookup.result && lookup.result.sha256 !== item.sha256) { failure = new DataValidationError('A media identifier already contains different bytes. Import this backup as a new profile.'); transaction.abort(); }
            else store.put(item);
          };
        }
        };
        if (!guard) write();
        else {
          const source = profiles.get(guard.profileId), retained = transaction.objectStore('snapshots').get([guard.profileId, guard.snapshotRevision]);
          retained.onsuccess = () => {
            try {
            if (!source.result || source.result.revision !== guard.revision) { failure = new RevisionConflictError(guard.revision, source.result?.revision ?? 0); transaction.abort(); return; }
            if (!retained.result || JSON.stringify(retained.result.board) !== guard.serialized) { failure = new DataValidationError('This recovery revision changed or is no longer retained. Refresh the recovery list.'); transaction.abort(); return; }
            write();
            } catch (error) { failure = error instanceof Error ? error : new Error('Recovery was interrupted.'); transaction.abort(); }
          };
        }
      };
      transaction.oncomplete = () => { signal?.removeEventListener('abort', cancel); notify(snapshot.id); resolve(saved); };
      transaction.onabort = () => { signal?.removeEventListener('abort', cancel); reject(failure ?? transaction.error ?? new Error('Saving was interrupted. The previous profile is unchanged.')); };
      transaction.onerror = () => { /* onabort owns rejection and the previous state remains intact. */ };
    });
  }
  async function saveProfile(board: Board, expectedRevision = board.revision): Promise<Board> { return commit(board, expectedRevision); }
  async function deleteProfile(id: string, expectedRevision?: number): Promise<void> {
    const db = await open();
    return new Promise((resolve, reject) => {
      let failure: Error | null = null;
      const tx = db.transaction(['profiles', 'snapshots', 'media'], 'readwrite');
      const request = tx.objectStore('profiles').get(id);
      request.onsuccess = () => {
        const current = request.result as Board | undefined;
        if (expectedRevision !== undefined && (current?.revision ?? 0) !== expectedRevision) { failure = new RevisionConflictError(expectedRevision, current?.revision ?? 0); tx.abort(); return; }
        tx.objectStore('profiles').delete(id);
        for (const name of ['snapshots', 'media']) {
          const cursor = tx.objectStore(name).index('profileId').openCursor(IDBKeyRange.only(id));
          cursor.onsuccess = () => { if (cursor.result) { cursor.result.delete(); cursor.result.continue(); } };
        }
      };
      tx.oncomplete = () => { notify(id); resolve(); }; tx.onabort = () => reject(failure ?? tx.error); tx.onerror = () => {};
    });
  }
  async function listSnapshots(profileId: string): Promise<Board[]> {
    const db = await open(); return new Promise((resolve, reject) => {
      const request = db.transaction('snapshots', 'readonly').objectStore('snapshots').index('profileId').getAll(profileId);
      request.onsuccess = () => { try { const boards = request.result.map(row => { validateBoard(row.board); if (row.board.id !== profileId || row.board.revision !== row.revision) throw new DataValidationError('A retained recovery revision has inconsistent identity.'); return row.board as Board; }); resolve(boards.sort((a, b) => b.revision - a.revision)); } catch (error) { reject(error); } }; request.onerror = () => reject(request.error);
    });
  }
  async function checkedSnapshot(profileId: string, snapshotRevision: number): Promise<{ board: Board; currentRevision: number; serialized: string; hash: string; media: MediaRecord[]; bytes: number }> {
    if (typeof profileId !== 'string' || !profileId || profileId.length > 256 || !Number.isSafeInteger(snapshotRevision) || snapshotRevision < 1) throw new DataValidationError('Choose a valid retained recovery revision.');
    const db = await open();
    const snapshot = await new Promise<{ board: Board; currentRevision: number; media: MediaRecord[] }>((resolve, reject) => {
      let board: Board, currentRevision: number, failure: Error | undefined; const media: MediaRecord[] = [];
      const tx = db.transaction(['profiles', 'snapshots', 'media'], 'readonly');
      const current = tx.objectStore('profiles').get(profileId), retained = tx.objectStore('snapshots').get([profileId, snapshotRevision]);
      retained.onsuccess = () => {
        try {
          if (!current.result || !retained.result) throw new DataValidationError('This recovery revision is no longer retained. Refresh the recovery list.');
          board = retained.result.board; validateBoard(board);
          if (board.id !== profileId || board.revision !== snapshotRevision) throw new DataValidationError('The recovery revision has inconsistent identity.');
          currentRevision = current.result.revision;
          const ids = currentMediaReferences(board); if (ids.size > 10000) throw new DataValidationError('This recovery revision contains too many media references.');
          for (const id of ids) {
            const lookup = tx.objectStore('media').get([profileId, id]);
            lookup.onsuccess = () => { if (!lookup.result) { failure = new DataValidationError('A picture or recording needed by this recovery revision is missing. The active profile is unchanged.'); tx.abort(); } else media.push(lookup.result); };
          }
        } catch (error) { failure = error instanceof Error ? error : new Error('The recovery revision could not be read.'); tx.abort(); }
      };
      tx.oncomplete = () => resolve({ board, currentRevision, media }); tx.onabort = () => reject(failure ?? tx.error); tx.onerror = () => {};
    });
    const serialized = JSON.stringify(snapshot.board);
    if (new TextEncoder().encode(serialized).length > MAX_BACKUP_BYTES) throw new DataValidationError('This recovery revision exceeds the 128 MiB profile limit.');
    const extension: Record<string,string> = { 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/webm':'webm','video/webm':'webm' };
    const canonical = (mime: string) => mime === 'audio/x-wav' ? 'audio/wav' : mime === 'audio/x-m4a' ? 'audio/mp4' : mime === 'video/webm' ? 'audio/webm' : mime;
    let bytes = 0; const kinds = new Map<string, Set<string>>();
    const addKind = (value: string | undefined, kind: string) => { if (value?.startsWith('media:')) { const id=value.slice(6), set=kinds.get(id)??new Set<string>();set.add(kind);kinds.set(id,set); } };
    for (const card of Object.values(snapshot.board.placements)) { addKind(card.image ?? (card.pictureId ? snapshot.board.pictures[card.pictureId]?.image : undefined), 'image'); addKind(card.audio, 'audio'); }
    const announcement=snapshot.board.settings.mistake_button_audio_data;
    if (['tts','customAudio'].includes(String(snapshot.board.settings.mistake_button_audio_type)) && typeof announcement==='string') addKind(announcement,'audio');
    const required = currentMediaReferences(snapshot.board);
    for (const item of snapshot.media) {
      if (item.profileId !== profileId || !required.has(item.id) || !MEDIA_MIME_TYPES.has(item.mime) || !(item.blob instanceof Blob) || !Number.isSafeInteger(item.size) || item.size < 1 || item.size > MAX_MEDIA_BYTES || item.blob.size !== item.size || item.blob.type.split(';')[0].toLowerCase() !== item.mime || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) throw new DataValidationError('A recovery media record has invalid size, identity or type.');
      bytes += item.size; if (bytes > MAX_BACKUP_BYTES) throw new DataValidationError('Recovery media exceeds the 128 MiB limit.');
      const checked=await validateResourceBlob(item.blob,`recovery.${extension[item.mime]}`);
      if (checked.sha256 !== item.sha256 || checked.mime !== canonical(item.mime) || [...kinds.get(item.id)??[]].some(kind=>!checked.mime.startsWith(`${kind}/`))) throw new DataValidationError('A recovery picture or recording failed its integrity or type check. The active profile is unchanged.');
    }
    return { ...snapshot, serialized, hash: await sha256(serialized), bytes };
  }
  async function previewSnapshot(profileId: string, snapshotRevision: number): Promise<RecoveryPreview> {
    const value = await checkedSnapshot(profileId, snapshotRevision);
    return { profileId, snapshotRevision, currentRevision: value.currentRevision, snapshotHash: value.hash, board: value.board, mediaCount: value.media.length, mediaBytes: value.bytes };
  }
  async function restoreSnapshotCopy(preview: Pick<RecoveryPreview, 'profileId' | 'snapshotRevision' | 'currentRevision' | 'snapshotHash'>): Promise<Board> {
    if (!preview || !Number.isSafeInteger(preview.currentRevision) || preview.currentRevision < 1 || typeof preview.snapshotHash !== 'string' || !/^[a-f0-9]{64}$/.test(preview.snapshotHash)) throw new DataValidationError('Preview a valid recovery revision before restoring.');
    const value = await checkedSnapshot(preview.profileId, preview.snapshotRevision);
    if (value.currentRevision !== preview.currentRevision) throw new RevisionConflictError(preview.currentRevision, value.currentRevision);
    if (value.hash !== preview.snapshotHash) throw new DataValidationError('The recovery revision changed after preview. Refresh the recovery list.');
    const now = new Date().toISOString(), board = structuredClone(value.board); board.id = newId('profile'); board.revision = 0;
    board.name = `${board.name.slice(0, 160)} · recovered revision ${preview.snapshotRevision}`; board.createdAt = now; board.updatedAt = now;
    for (const key of Object.keys(board.settings)) if (key.startsWith('web_cloud_')) delete board.settings[key];
    const media = value.media.map(item => ({ ...item, profileId: board.id, createdAt: now }));
    return commit(board, 0, media, undefined, { profileId: preview.profileId, revision: preview.currentRevision, snapshotRevision: preview.snapshotRevision, serialized: value.serialized });
  }
  async function listMedia(profileId: string): Promise<MediaRecord[]> {
    const db = await open(); return new Promise((resolve, reject) => {
      const request = db.transaction('media', 'readonly').objectStore('media').index('profileId').getAll(profileId);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  }
  async function getMedia(profileId: string, id: string): Promise<Blob | undefined> {
    const db = await open(); return new Promise((resolve, reject) => {
      const request = db.transaction('media', 'readonly').objectStore('media').get([profileId, id]);
      request.onsuccess = () => resolve(request.result?.blob); request.onerror = () => reject(request.error);
    });
  }
  async function putMedia(profileId: string, blob: Blob, id = newId('media')): Promise<string> {
    const mime = blob.type.split(';')[0].toLowerCase();
    if (!id || id.length > 256 || !MEDIA_MIME_TYPES.has(mime) || blob.size <= 0 || blob.size > MAX_MEDIA_BYTES) throw new DataValidationError('Choose an image or recording up to 32 MiB.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const item: MediaRecord = { id, profileId, blob: blob.slice(0, blob.size, mime), sha256: await sha256(bytes), size: blob.size, mime, createdAt: new Date().toISOString() };
    const db = await open();
    return new Promise((resolve, reject) => {
      let failure: Error | null = null;
      const tx = db.transaction(['profiles', 'media'], 'readwrite');
      const lookup = tx.objectStore('profiles').get(profileId);
      lookup.onsuccess = () => {
        if (!lookup.result) { failure = new DataValidationError('Save the profile before adding media.'); tx.abort(); return; }
        const store = tx.objectStore('media'); const previous = store.get([profileId, id]);
        previous.onsuccess = () => {
          if (previous.result && previous.result.sha256 !== item.sha256) { failure = new DataValidationError('Media identifiers are immutable. Choose a new identifier for changed media.'); tx.abort(); }
          else store.put(item);
        };
      };
      tx.oncomplete = () => resolve(id); tx.onabort = () => reject(failure ?? tx.error); tx.onerror = () => {};
    });
  }
  async function removeMedia(profileId: string, id: string): Promise<void> {
    const db = await open(); return new Promise((resolve, reject) => {
      let failure: Error | null = null;
      const tx = db.transaction(['profiles', 'snapshots', 'media'], 'readwrite');
      const current = tx.objectStore('profiles').get(profileId);
      const snapshots = tx.objectStore('snapshots').index('profileId').getAll(profileId);
      snapshots.onsuccess = () => {
        const boards: Board[] = [current.result, ...snapshots.result.map(row => row.board)].filter(Boolean);
        const references = (board: Board) => currentMediaReferences(board).has(id);
        if (boards.some(references)) { failure = new DataValidationError('This media is referenced by the profile or a recovery snapshot.'); tx.abort(); }
        else tx.objectStore('media').delete([profileId, id]);
      };
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(failure ?? tx.error); tx.onerror = () => {};
    });
  }
  async function restoreBackup(backup: WebBackup, options: { asNew?: boolean; expectedRevision?: number } = {}): Promise<Board> {
    validateBoard(backup.profile); await validateBackupMedia(backup.media);
    const profile = structuredClone(backup.profile);
    const asNew = options.asNew ?? true;
    if (asNew) { profile.id = newId('profile'); profile.revision = 0; }
    const media = backup.media.map(item => ({ id: item.id, profileId: profile.id, blob: new Blob([decodeBase64(item.base64).buffer as ArrayBuffer], { type: item.mime }),
      sha256: item.sha256, size: item.bytes, mime: item.mime, createdAt: new Date().toISOString() }));
    return commit(profile, asNew ? 0 : options.expectedRevision ?? profile.revision, media);
  }
  async function exportProfile(id: string): Promise<string> {
    const db = await open();
    // Read the profile and media in the same transaction, so concurrent writes cannot mix revisions.
    const snapshot = await new Promise<{ board: Board; media: MediaRecord[] }>((resolve, reject) => {
      const tx = db.transaction(['profiles', 'media'], 'readonly');
      const profile = tx.objectStore('profiles').get(id); const media = tx.objectStore('media').index('profileId').getAll(id);
      tx.oncomplete = () => profile.result ? resolve({ board: profile.result, media: media.result }) : reject(new DataValidationError('Profile not found'));
      tx.onabort = () => reject(tx.error); tx.onerror = () => {};
    });
    const items: BackupMedia[] = [];
    for (const item of snapshot.media) items.push({ id: item.id, mime: item.mime, bytes: item.size, sha256: item.sha256, base64: encodeBase64(new Uint8Array(await item.blob.arrayBuffer())) });
    return exportBackup(snapshot.board, items);
  }
  async function exportFolder(profileId: string, folderId: string): Promise<string> {
    const db = await open();
    const snapshot = await new Promise<{ board: Board; media: MediaRecord[] }>((resolve, reject) => {
      let board: Board; const media: MediaRecord[] = []; let failure: Error | undefined;
      const tx = db.transaction(['profiles', 'media'], 'readonly');
      const request = tx.objectStore('profiles').get(profileId);
      request.onsuccess = () => {
        try {
          if (!request.result) throw new DataValidationError('Profile not found.');
          board = createFolderPack(request.result, folderId);
          const ids = folderClosure(board, folderPackEntry(board)).mediaIds;
          for (const id of ids) {
            const lookup = tx.objectStore('media').get([profileId, id]);
            lookup.onsuccess = () => { if (!lookup.result) { failure = new DataValidationError('A local picture or recording used by this folder is missing. Repair that card before sharing the folder.'); tx.abort(); } else media.push(lookup.result); };
          }
        } catch (error) { failure = error instanceof Error ? error : new Error('Folder export failed.'); tx.abort(); }
      };
      tx.oncomplete = () => resolve({ board, media }); tx.onabort = () => reject(failure ?? tx.error); tx.onerror = () => {};
    });
    const items: BackupMedia[] = [];
    for (const item of snapshot.media) items.push({ id: item.id, mime: item.mime, bytes: item.size, sha256: item.sha256, base64: encodeBase64(new Uint8Array(await item.blob.arrayBuffer())) });
    return exportBackup(snapshot.board, items);
  }
  async function appendFolderBackup(board: Board, backup: WebBackup, parentId: string): Promise<Board> {
    await validateBackupMedia(backup.media);
    const appended = appendFolderPack(board, backup.profile, parentId);
    const available = new Map(backup.media.map(item => [item.id, item]));
    const media: MediaRecord[] = [];
    for (const [oldId, id] of Object.entries(appended.mediaIds)) {
      const item = available.get(oldId);
      if (!item) throw new DataValidationError('This folder backup is missing a referenced local picture or recording.');
      media.push({ id, profileId: board.id, blob: new Blob([decodeBase64(item.base64).buffer as ArrayBuffer], { type: item.mime }),
        sha256: item.sha256, size: item.bytes, mime: item.mime, createdAt: new Date().toISOString() });
    }
    return commit(appended.board, board.revision, media);
  }
  async function attachResourceBatch(board: Board, batch: ResourceBatch, signal?: AbortSignal): Promise<Board> {
    if (batch.profileId !== board.id || batch.revision !== board.revision) throw new DataValidationError('The profile changed. Preview resource matches again.');
    if (!batch.media.length || batch.media.length > MAX_RESOURCE_FILES || batch.media.reduce((sum, item) => sum + item.blob.size, 0) > MAX_RESOURCE_BYTES || batch.bindings.length > 500_000) throw new DataValidationError('Resource batch exceeds its limits or is empty.');
    const records: MediaRecord[] = []; const items = new Map<string, ResourceBatch['media'][number]>();
    for (const item of batch.media) {
      if (signal?.aborted) throw new DOMException('Resource import canceled', 'AbortError');
      if (typeof item.id !== 'string' || !item.id || item.id.length > 256 || items.has(item.id) || normalizeResourcePath(item.path) !== item.path) throw new DataValidationError('Invalid resource identifier or path.');
      const checked = await validateResourceBlob(item.blob, item.path);
      if (checked.sha256 !== item.sha256 || checked.mime !== item.mime || item.size !== item.blob.size) throw new DataValidationError('Resource bytes changed after preview.');
      items.set(item.id, item); records.push({ ...item, profileId: board.id, createdAt: new Date().toISOString() });
    }
    const placements = { ...board.placements }; const seen = new Set<string>(); const used = new Set<string>();
    for (const binding of batch.bindings) {
      const card = board.placements[binding.cardId]; const item = items.get(binding.mediaId); const key = `${binding.cardId}\0${binding.field}`;
      if (!card || !['image', 'audio'].includes(binding.field) || !item || seen.has(key) || card[binding.field] !== binding.sourceRef || normalizeResourcePath(binding.sourceRef) !== item.path || !item.mime.startsWith(`${binding.field === 'image' ? 'image' : 'audio'}/`)) throw new DataValidationError('A resource binding no longer matches the preview.');
      const raw = { ...placements[card.id].raw }; const sourceKey = `_web_source_${binding.field}`; let preservedKey = sourceKey; let suffix = 1;
      while (Object.hasOwn(raw, preservedKey) && raw[preservedKey] !== binding.sourceRef) preservedKey = `${sourceKey}_${suffix++}`;
      raw[preservedKey] = binding.sourceRef;
      seen.add(key); used.add(item.id); placements[card.id] = { ...placements[card.id], raw, [binding.field]: `media:${item.id}` };
    }
    if (used.size !== items.size) throw new DataValidationError('A staged resource has no confirmed card binding.');
    return commit({ ...board, placements }, batch.revision, records, signal);
  }
  function subscribe(listener: (profileId: string) => void): () => void {
    listeners.add(listener);
    if (!channel && typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`${options.databaseName ?? DATABASE_NAME}:changes`);
      channel.onmessage = event => { if (typeof event.data === 'string') for (const callback of listeners) callback(event.data); };
    }
    return () => { listeners.delete(listener); if (!listeners.size) { channel?.close(); channel = undefined; } };
  }
  async function close(): Promise<void> { if (connection) (await connection).close(); connection = undefined; channel?.close(); channel = undefined; }
  return { loadProfile, listProfiles, saveProfile, deleteProfile, listSnapshots, previewSnapshot, restoreSnapshotCopy, listMedia, getMedia, putMedia, removeMedia, restoreBackup, exportProfile, exportFolder, appendFolderBackup, attachResourceBatch, subscribe, close };
}
export const repository = createRepository();
export const { loadProfile, listProfiles, saveProfile, deleteProfile, listSnapshots, previewSnapshot, restoreSnapshotCopy, listMedia, getMedia, putMedia, removeMedia, restoreBackup, exportProfile, exportFolder, appendFolderBackup, attachResourceBatch } = repository;
