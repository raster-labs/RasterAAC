import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { type Board, addPhrase, createPhraseFolder, createStarterProfile, deletePhraseFolder, duplicatePhraseFolder, exportBackup, importAvazTables, materializePhraseFolders, movePhrases, parseBackup, phraseLibrary, preferredPhraseFolderId, renamePhraseFolder, setPreferredPhraseFolder, sha256, updatePhrase, validateBoard } from '../src/index.ts';
import { sourceFixture, sourceSettings } from './fixture.ts';
import { createRepository, RevisionConflictError } from '../../../apps/web/src/data/repository.ts';

function source() {
  const tables = sourceFixture();
  tables.ZQUICKACCESSFOLDERS = [
    { Z_PK: 800, Z_FOLDER_IDENTIFIER: 42, Z_FOLDER_NAME: 'Greetings', Z_IS_DEFAULT: 1, FUTURE_FOLDER: { retained: true } },
    { Z_PK: 801, Z_FOLDER_IDENTIFIER: 43, Z_FOLDER_NAME: 'Empty', Z_IS_DEFAULT: 0 },
  ];
  tables.ZQUICKACCESSCONTENT = Array.from({ length: 28 }, (_, index) => ({ Z_PK: index + 1, Z_DATA_IDENTIFIER: index % 9, Z_FOLDER_IDENTIFIER: 42, Z_QUICK_TEXT: `Synthetic phrase ${index}`, Z_IS_DEFAULT: index === 0 ? 1 : 0, FUTURE_PHRASE: ['retain', index] }));
  return importAvazTables(tables, sourceSettings);
}
test('quick-access imports preserve all rows, application folder IDs, empty folders and source defaults', () => {
  const board = source(); validateBoard(board);
  assert.equal(board.phrases.length, 28); assert.equal(new Set(board.phrases.map(row => row.id)).size, 28);
  assert.deepEqual(board.phraseFolders!.map(row => row.id), ['42', '43']);
  assert.equal(board.phraseFolders![0].raw!.Z_PK, 800); assert.equal(board.phraseFolders![0].isDefault, true);
  assert.equal(board.phrases[0].isDefault, true); assert.equal(preferredPhraseFolderId(board), undefined);
  assert.equal(phraseLibrary(board).folders.length, 2);
});

test('legacy profiles derive folders once; ID and name-only references normalize without editing raw rows', () => {
  const current = source(); const legacy = structuredClone(current); delete legacy.phraseFolders;
  legacy.phrases.push({ id: 'old-web', text: 'Synthetic local sentence', folderName: 'Personal' });
  const next = materializePhraseFolders(legacy); validateBoard(next);
  assert.equal(next.phraseFolders!.length, 3); assert.ok(next.phrases.at(-1)!.folderId);
  assert.deepEqual(next.raw, current.raw); assert.equal(legacy.phrases.at(-1)!.folderId, undefined);
  assert.deepEqual(phraseLibrary(next), phraseLibrary(next));
  const removed = deletePhraseFolder(next, '42', { strategy: 'delete' });
  assert.equal(removed.raw!.tables.ZQUICKACCESSCONTENT.length, 28);
  assert.equal(phraseLibrary(removed).folders.some(row => row.id === '42'), false);
});

test('empty folders and renamed source folders survive native backup without mutating metadata', async () => {
  const original = source(); let board = renamePhraseFolder(original, '42', 'Useful sentences');
  board = createPhraseFolder(board, 'Travel', { id: 'personal-empty' });
  const restored = (await parseBackup(await exportBackup(board))).profile;
  assert.deepEqual(restored, JSON.parse(JSON.stringify(board))); assert.equal(restored.phraseFolders!.at(-1)!.name, 'Travel');
  assert.equal(restored.phrases[0].folderName, 'Useful sentences');
  assert.equal(restored.phraseFolders![0].isDefault, true); assert.deepEqual(restored.raw, original.raw);
  assert.equal(restored.phraseFolders![0].raw!.Z_FOLDER_NAME, 'Greetings');
  assert.throws(() => createPhraseFolder(board, ' travel '), /already/);
  assert.throws(() => renamePhraseFolder(board, '42', 'Empty'), /already/);
});

test('save to new or existing folder and preferred save target are atomic immutable operations', () => {
  const original = source(); let board = setPreferredPhraseFolder(original, '43');
  board = addPhrase(board, ' Preferred phrase '); assert.equal(board.phrases.at(-1)!.folderId, '43');
  board = addPhrase(board, 'New topic phrase', { newFolderName: 'Topic' });
  assert.equal(board.phrases.at(-1)!.folderId, board.phraseFolders!.at(-1)!.id);
  board = addPhrase(board, 'Explicit unfiled', { folderId: null }); assert.equal(board.phrases.at(-1)!.folderId, undefined);
  assert.equal(original.phrases.length, 28); assert.equal(original.phraseFolders!.length, 2);
  assert.equal(original.phraseFolders![0].isDefault, true); assert.equal(board.phraseFolders![0].isDefault, true);
  assert.throws(() => addPhrase(board, 'Invalid', { folderId: 'missing' }), /unavailable/);
  assert.throws(() => addPhrase(board, 'Invalid', { folderId: '43', newFolderName: 'Other' }), /either/);
  assert.throws(() => addPhrase(board, '', { newFolderName: 'Not committed' }), /phrase/);
  assert.equal(board.phraseFolders!.some(folder => folder.name === 'Not committed'), false);
});

test('phrase rename/move/copy and folder duplication preserve raw records while allocating fresh personal IDs', () => {
  const original = source(); const id = original.phrases[0].id;
  const edited = updatePhrase(original, id, { text: 'Edited sentence', folderId: '43' });
  assert.equal(edited.phrases[0].folderName, 'Empty'); assert.equal(edited.phrases[0].isDefault, true);
  assert.deepEqual(edited.phrases[0].raw, original.phrases[0].raw);
  const copied = movePhrases(edited, [id], '42', { copy: true });
  assert.notEqual(copied.phrases.at(-1)!.id, id); assert.equal(copied.phrases.at(-1)!.isDefault, false);
  assert.deepEqual(copied.phrases.at(-1)!.raw, original.phrases[0].raw);
  const duplicated = duplicatePhraseFolder(original, '42', 'Personal copy');
  assert.equal(duplicated.phrases.length, 56); assert.equal(duplicated.phraseFolders!.at(-1)!.isDefault, false);
  assert.equal(new Set(duplicated.phrases.map(phrase => phrase.id)).size, 56);
  assert.deepEqual(duplicated.phraseFolders!.at(-1)!.raw, original.phraseFolders![0].raw);
  assert.deepEqual(duplicated.raw, original.raw);
  assert.throws(() => movePhrases(original, [id, id], null), /once/);
  assert.throws(() => movePhrases(original, ['missing'], null), /existing/);
});

test('folder deletion keeps, moves or deletes phrases explicitly and clears only its preferred reference', async () => {
  const original = setPreferredPhraseFolder(source(), '42');
  const unfiled = deletePhraseFolder(original, '42');
  assert.equal(unfiled.phrases.length, 28); assert.equal(unfiled.phrases[0].folderId, undefined); assert.equal(unfiled.phrases[0].folderName, undefined);
  assert.equal(preferredPhraseFolderId(unfiled), undefined); assert.deepEqual(unfiled.raw, original.raw);
  const moved = deletePhraseFolder(original, '42', { strategy: 'move', destinationId: '43' });
  assert.ok(moved.phrases.every(phrase => phrase.folderId === '43')); assert.equal(moved.phrases[0].id, original.phrases[0].id);
  const empty = deletePhraseFolder(deletePhraseFolder(original, '42', { strategy: 'delete' }), '43');
  const restored = (await parseBackup(await exportBackup(empty))).profile;
  assert.deepEqual(restored.phraseFolders, []); assert.deepEqual(phraseLibrary(restored), { folders: [], phrases: [] });
  assert.equal(restored.raw!.tables.ZQUICKACCESSFOLDERS.length, 2);
  assert.throws(() => deletePhraseFolder(original, '42', { strategy: 'move', destinationId: '42' }), /different/);
  assert.throws(() => deletePhraseFolder(original, '43', { strategy: 'move', destinationId: 'missing' }), /unavailable/);
});

test('malformed consumed folder fields and dangling references fail even with a valid backup checksum', async () => {
  const board = source();
  const invalid = [
    { phraseFolders: [{ id: '42', name: {} }] }, { phraseFolders: [{ id: '42', name: 'Folder', isDefault: 1 }] },
    { phraseFolders: [null] }, { phraseFolders: [board.phraseFolders![0], board.phraseFolders![0]] },
    { phrases: [{ ...board.phrases[0], folderId: 'absent' }] }, { phrases: [{ ...board.phrases[0], isDefault: {} }] },
    { settings: { ...board.settings, web_phrase_folder_id: 'absent' } },
  ];
  for (const patch of invalid) {
    const malformed = { ...board, ...patch } as Board; assert.throws(() => validateBoard(malformed), /phrase/i);
    const body = { format: 'aac-web-backup', schemaVersion: 1, createdAt: new Date().toISOString(), profile: malformed, media: [] };
    await assert.rejects(parseBackup(JSON.stringify({ ...body, sha256: await sha256(JSON.stringify(body)) })), /phrase/i);
  }
});

test('phrase changes are one revision, malformed changes do not commit, and concurrent windows cannot erase edits', async () => {
  const repo = createRepository({ databaseName: `phrase-test-${crypto.randomUUID()}` });
  try {
    const initial = await repo.saveProfile(source()); const other = await repo.saveProfile(createStarterProfile('Other profile'));
    const changed = await repo.saveProfile(addPhrase(initial, 'Synthetic personal sentence', { newFolderName: 'Personal' }));
    assert.equal(changed.revision, initial.revision + 1); assert.equal((await repo.listSnapshots(initial.id)).length, 1);
    await assert.rejects(repo.saveProfile(renamePhraseFolder(initial, '42', 'Stale')), RevisionConflictError);
    await assert.rejects(repo.saveProfile({ ...changed, phraseFolders: [{ id: 'broken', name: {} }] } as unknown as Board), /phrase/i);
    assert.deepEqual(await repo.loadProfile(initial.id), changed); assert.deepEqual(await repo.loadProfile(other.id), other);
    const restored = await repo.restoreBackup(await parseBackup(await repo.exportProfile(initial.id)));
    assert.deepEqual(restored.phraseFolders, changed.phraseFolders); assert.deepEqual(restored.phrases, changed.phrases);
  } finally { await repo.close(); }
});
