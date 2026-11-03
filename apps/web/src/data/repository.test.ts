import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile, parseBackup } from '@avaz/domain';
import { createRepository, RevisionConflictError } from './repository.ts';

const fresh = () => createRepository({ databaseName: `test-${crypto.randomUUID()}` });
const png = () => new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], { type: 'image/png' });

test('atomic revisions allow one concurrent writer and retain two prior states', async () => {
  const repo = fresh();
  try {
    let board = await repo.saveProfile(createStarterProfile()); assert.equal(board.revision, 1);
    const attempts = await Promise.allSettled([repo.saveProfile({ ...board, name: 'Window A' }), repo.saveProfile({ ...board, name: 'Window B' })]);
    assert.equal(attempts.filter(row => row.status === 'fulfilled').length, 1);
    assert.ok(attempts.some(row => row.status === 'rejected' && row.reason instanceof RevisionConflictError));
    board = (await repo.loadProfile(board.id))!; assert.equal(board.revision, 2);
    board = await repo.saveProfile({ ...board, name: 'Revision 3' });
    board = await repo.saveProfile({ ...board, name: 'Revision 4' });
    assert.deepEqual((await repo.listSnapshots(board.id)).map(row => row.revision), [3, 2]);
    await assert.rejects(repo.saveProfile({ ...board, homeId: 'missing' }), /home/i);
    assert.equal((await repo.loadProfile(board.id))!.revision, 4);
    await assert.rejects(repo.deleteProfile(board.id, 1), RevisionConflictError);
    assert.ok(await repo.loadProfile(board.id));
  } finally { await repo.close(); }
});

test('profile and media backup restore is isolated and scoped deletion preserves others', async () => {
  const repo = fresh();
  try {
    let first = await repo.saveProfile(createStarterProfile('First'));
    const second = await repo.saveProfile(createStarterProfile('Second'));
    await repo.putMedia(first.id, png(), 'image-one');
    assert.equal(await repo.getMedia(second.id, 'image-one'), undefined);
    const cardId = 'starter:40:feel:0';
    first = await repo.saveProfile({ ...first, placements: { ...first.placements, [cardId]: { ...first.placements[cardId], image: 'media:image-one' } } });
    await assert.rejects(repo.removeMedia(first.id, 'image-one'), /referenced/);
    await assert.rejects(repo.putMedia(first.id, new Blob(['changed'], { type: 'image/png' }), 'image-one'), /immutable/);
    const backup = await parseBackup(await repo.exportProfile(first.id));
    const restored = await repo.restoreBackup(backup);
    assert.notEqual(restored.id, first.id); assert.equal(restored.revision, 1);
    assert.deepEqual(new Uint8Array(await (await repo.getMedia(restored.id, 'image-one'))!.arrayBuffer()), new Uint8Array(await png().arrayBuffer()));
    const broken = structuredClone(backup); broken.media[0].sha256 = 'invalid';
    await assert.rejects(repo.restoreBackup(broken), /integrity/);
    assert.equal((await repo.listProfiles()).length, 3);
    await repo.deleteProfile(first.id, first.revision);
    assert.equal(await repo.getMedia(first.id, 'image-one'), undefined);
    assert.ok(await repo.getMedia(restored.id, 'image-one'));
    assert.ok(await repo.loadProfile(second.id));
  } finally { await repo.close(); }
});

test('adding media to an absent profile aborts and rejects executable MIME types', async () => {
  const repo = fresh();
  try {
    await assert.rejects(repo.putMedia('absent', png()), /Save the profile/);
    assert.equal((await repo.listMedia('absent')).length, 0);
    const profile = await repo.saveProfile(createStarterProfile());
    await assert.rejects(repo.putMedia(profile.id, new Blob(['<svg/>'], { type: 'image/svg+xml' })), /image or recording/);
  } finally { await repo.close(); }
});

test('announcement recordings remain protected through profile and recovery references', async () => {
 const repo=fresh();
 try {
  let board=await repo.saveProfile(createStarterProfile());
  await repo.putMedia(board.id,new Blob([Uint8Array.of(73,68,51)],{type:'audio/mpeg'}),'announcement');
  board=await repo.saveProfile({...board,settings:{...board.settings,mistake_button_audio_type:'customAudio',mistake_button_audio_data:'media:announcement'}});
  await assert.rejects(repo.removeMedia(board.id,'announcement'),/referenced/);
  board=await repo.saveProfile({...board,settings:{...board.settings,mistake_button_audio_type:'original'}});
  await assert.rejects(repo.removeMedia(board.id,'announcement'),/referenced/);
  const restored=await repo.restoreBackup(await parseBackup(await repo.exportProfile(board.id)));
  assert.ok(await repo.getMedia(restored.id,'announcement'));
 } finally { await repo.close(); }
});

test('folder export excludes unrelated media and append atomically namespaces media with a recovery revision', async () => {
  const repo = fresh();
  try {
    let source = await repo.saveProfile(createStarterProfile('Source'));
    await repo.putMedia(source.id, png(), 'used'); await repo.putMedia(source.id, png(), 'unrelated');
    const card = source.placements['starter:40:colors:0'];
    source = await repo.saveProfile({ ...source, placements: { ...source.placements, [card.id]: { ...card, image: 'media:used' } } });
    const text = await repo.exportFolder(source.id, 'starter:40:clothes:colors-link'); const backup = await parseBackup(text);
    assert.equal(backup.media.length, 1); assert.equal(backup.media[0].id, 'used'); assert.equal(backup.profile.raw, undefined);
    const target = await repo.saveProfile(createStarterProfile('Target'));
    const saved = await repo.appendFolderBackup(target, backup, target.homeId);
    assert.equal(saved.revision, target.revision + 1); assert.equal(saved.id, target.id);
    const entries = await repo.listMedia(target.id); assert.equal(entries.length, 1); assert.notEqual(entries[0].id, 'used');
    assert.ok(Object.values(saved.placements).some(item => item.image === `media:${entries[0].id}`));
    assert.equal((await repo.listSnapshots(target.id))[0].revision, target.revision);
    const beforeCount = entries.length;
    await assert.rejects(repo.appendFolderBackup(target, backup, target.homeId), RevisionConflictError);
    assert.equal((await repo.listMedia(target.id)).length, beforeCount);
    assert.equal((await repo.loadProfile(target.id))!.revision, saved.revision);
    const missing = structuredClone(backup); missing.media = [];
    await assert.rejects(repo.appendFolderBackup(saved, missing, saved.homeId), /missing/);
    assert.equal((await repo.loadProfile(target.id))!.revision, saved.revision);
    assert.equal((await repo.listMedia(target.id)).length, beforeCount);
    const undone = await repo.saveProfile({ ...target, revision: saved.revision });
    assert.equal(Object.keys(undone.placements).length, Object.keys(target.placements).length);
  } finally { await repo.close(); }
});

test('malformed consumed metadata never replaces a valid persisted profile', async () => {
  const repo = fresh();
  try {
    const before = await repo.saveProfile(createStarterProfile('Safe profile'));
    const malformed = structuredClone(before);
    malformed.overrides = [{ ZLINKED_PAGESET_ID: { unexpected: true }, ZPAGESET_ID: 'starter:40:core:0', ZROW_INDEX: 0 }];
    await assert.rejects(repo.saveProfile(malformed), /override/i);
    const invalidPhrase = structuredClone(before); (invalidPhrase.phrases[0] as unknown as Record<string, unknown>).folderName = { unexpected: true };
    await assert.rejects(repo.saveProfile(invalidPhrase), /phrase/i);
    assert.deepEqual(await repo.loadProfile(before.id), before);
    assert.equal((await repo.listSnapshots(before.id)).length, 0);
    assert.equal((await repo.listMedia(before.id)).length, 0);
  } finally { await repo.close(); }
});
