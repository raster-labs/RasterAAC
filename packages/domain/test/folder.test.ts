import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFolderPack, createFolderPack, folderClosure, folderPackEntry, createStarterProfile, importAvazTables, resolveFolder, effectiveProps, validateBoard } from '../src/index.ts';
import { sourceFixture, sourceSettings } from './fixture.ts';

test('folder export follows linked and jump dependencies without unrelated profile content', () => {
  const source = importAvazTables(sourceFixture(), { ...sourceSettings, private_setting: 'exclude-setting', web_sync_profile: 'exclude-server-id' });
  source.history = [{ id: 'private-history', text: 'exclude-history', createdAt: '2026-01-01' }];
  source.phrases = [{ id: 'private-phrase', text: 'exclude-phrase' }];
  source.placements['201'].extra!.future = { preserve: 'selected-card-property' };
  const pack = createFolderPack(source, '300'); validateBoard(pack);
  const closure = folderClosure(source, '300');
  assert.equal(closure.descendantCount, 2); assert.equal(closure.dependencyCount, 4);
  assert.equal(Object.keys(pack.placements).length, 7); assert.equal(Object.keys(pack.pictures).length, 1);
  assert.equal(folderPackEntry(pack), '300'); assert.equal(pack.grid, 40);
  assert.equal(pack.placements['300'].parentId, pack.homeId);
  assert.equal(pack.placements['200'].parentId, null);
  assert.equal(pack.placements['100'], undefined); assert.equal(pack.placements['101'], undefined);
  assert.equal(pack.raw, undefined); assert.equal(pack.phrases.length, 0); assert.equal(pack.history!.length, 0);
  const text = JSON.stringify(pack);
  for (const excluded of ['exclude-setting', 'exclude-server-id', 'exclude-history', 'exclude-phrase', 'FUTURE_TABLE']) assert.ok(!text.includes(excluded));
  assert.ok(text.includes('selected-card-property')); assert.equal(pack.placements['201'].raw!.ZID, 201);
});

test('append remaps every authoritative identity and keeps original slots, raw fields and scoped overrides', () => {
  const incoming = createFolderPack(importAvazTables(sourceFixture(), sourceSettings), '300');
  incoming.placements['201'].image = 'media:photo'; incoming.placements['201'].audio = 'media:voice';
  incoming.placements['201'].extra!.imageData = 'media:photo';
  const target = createStarterProfile(); const before = JSON.stringify(target);
  const result = appendFolderPack(target, incoming, target.homeId, { namespace: 'test-import' });
  validateBoard(result.board); assert.equal(JSON.stringify(target), before);
  assert.equal(result.board.id, target.id); assert.equal(result.board.settings, target.settings); assert.equal(result.board.phrases, target.phrases);
  for (const [id, card] of Object.entries(target.placements)) assert.equal(result.board.placements[id], card);
  const alias = result.board.placements[result.cardIds['301']]; const blue = result.board.placements[result.cardIds['201']];
  assert.equal(resolveFolder(result.board, alias).parentId, result.cardIds['200']);
  assert.equal(blue.pictureId, result.pictureIds['700']); assert.equal(blue.image, `media:${result.mediaIds.photo}`);
  assert.equal(blue.audio, `media:${result.mediaIds.voice}`); assert.equal(blue.extra!.imageData, blue.image);
  assert.equal(blue.raw!.ZID, 201); assert.equal(blue.raw!.ZPARENT_ID, 200);
  const jump = result.board.placements[result.cardIds['203']].action;
  assert.equal(jump?.type === 'jump' ? jump.targetId : undefined, result.rootId);
  assert.equal(effectiveProps(result.board, blue, alias.id).col, 4);
  assert.equal(result.board.placements[result.rootId].parentId, target.homeId);
  const second = appendFolderPack(result.board, incoming, target.homeId);
  assert.notEqual(second.rootId, result.rootId); assert.equal(Object.keys(second.cardIds).length, 6);
});

test('bad targets, cyclic pointers, wrong presets and identifier collisions reject before any mutation', () => {
  const incoming = createFolderPack(importAvazTables(sourceFixture(), sourceSettings), '300'); const target = createStarterProfile();
  const before = JSON.stringify(target);
  const first = appendFolderPack(target, incoming, target.homeId, { namespace: 'collision' });
  assert.throws(() => appendFolderPack(first.board, incoming, target.homeId, { namespace: 'collision' }), /collision/i);
  assert.throws(() => appendFolderPack(target, { ...incoming, grid: 24, homeId: incoming.homeId }, target.homeId), /home|grid/i);
  const bad = structuredClone(incoming); bad.placements['203'].action = { type: 'jump', targetId: 'missing' };
  assert.throws(() => appendFolderPack(target, bad, target.homeId), /missing/);
  const cycle = structuredClone(incoming); cycle.placements['200'].pointer = '301';
  assert.throws(() => createFolderPack(cycle, '300'), /cycle/);
  assert.throws(() => appendFolderPack(target, incoming, 'starter:40:clothes:colors-link'), /original folder/);
  assert.equal(JSON.stringify(target), before);
});

test('an exported linked entry remains an alias and carries its target without its source siblings', () => {
  const board = createStarterProfile(); const id = 'starter:40:clothes:colors-link';
  const pack = createFolderPack(board, id);
  assert.equal(folderPackEntry(pack), id); assert.equal(pack.placements[id].parentId, pack.homeId);
  assert.equal(pack.placements['starter:40:clothes:0'], undefined);
  assert.equal(resolveFolder(pack, id).parentId, 'starter:40:colors');
  assert.equal(Object.keys(pack.homeIds).length, 1);
});

test('a jump to an ancestor preserves the entry occurrence and its original position there', () => {
  const source = importAvazTables(sourceFixture(), sourceSettings);
  source.placements['203'].action = { type: 'jump', targetId: '100' };
  const pack = createFolderPack(source, '300');
  const replacement = Object.values(pack.placements).find(card => card.parentId === '100' && card.pointer === '300');
  assert.ok(replacement); assert.equal(replacement.col, source.placements['300'].col);
  assert.equal(pack.placements['300'].parentId, pack.homeId);
  const target = createStarterProfile(); const appended = appendFolderPack(target, pack, target.homeId);
  const copiedReplacement = appended.board.placements[appended.cardIds[replacement.id]];
  assert.equal(copiedReplacement.pointer, appended.rootId);
  assert.equal(copiedReplacement.parentId, appended.cardIds['100']);
  validateBoard(appended.board);
});
