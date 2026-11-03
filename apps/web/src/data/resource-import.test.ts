import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile } from '@avaz/domain';
import { normalizeResourcePath, planResources, prepareResources, validateResourceBlob } from './resource-import.ts';
import { createRepository, RevisionConflictError } from './repository.ts';

function picture(path: string, content?: Uint8Array): File {
  const bytes = content ?? new Uint8Array(24); if (!content) { bytes.set([137,80,78,71,13,10,26,10]); bytes.set([73,72,68,82],12);const view=new DataView(bytes.buffer);view.setUint32(16,10);view.setUint32(20,10); }
  const file = new File([bytes.buffer as ArrayBuffer], path.split('/').at(-1)!, { type: 'image/png' });
  Object.defineProperty(file, 'webkitRelativePath', { value: path }); return file;
}
function boardWithReferences() {
  const board = createStarterProfile(); board.placements['starter:40:core:0'].image = 'pictures/a.png';
  board.placements['starter:24:core:0'].image = 'pictures/a.png';
  board.placements['starter:40:core:1'].image = 'other/a.png';
  board.placements['starter:40:core:0'].raw = { source: 'retained', _web_source_image: 'unknown-original-field' };
  return board;
}

test('exact path namespace matching requires explicit root removal and never guesses by basename', () => {
  const board = boardWithReferences(); const files = [picture('selected/pictures/a.png')];
  const full = planResources(board, files); assert.equal(full.matches.length, 0); assert.equal(full.unmatchedFiles.length, 1);
  const stripped = planResources(board, files, { stripRootFolder: true });
  assert.equal(stripped.matches.length, 1); assert.equal(stripped.matches[0].path, 'pictures/a.png'); assert.equal(stripped.matches[0].bindings.length, 2);
  assert.ok(stripped.unmatchedReferences.includes('other/a.png'));
  assert.equal(normalizeResourcePath('./pictures\\a.png'), 'pictures/a.png');
  for (const bad of ['/absolute/a.png', '../pictures/a.png', 'https://example.com/a.png', 'pictures/../a.png']) assert.equal(normalizeResourcePath(bad), undefined);
  assert.equal(planResources(board, [picture('selected/Pictures/a.png')], { stripRootFolder: true }).matches.length, 0);
});

test('normalized duplicate paths are ambiguous and unsupported formats are explicit', () => {
  const board = boardWithReferences(); const files = [picture('root/pictures/a.png'), picture('root/pictures/./a.png'), picture('root/icon.svg')];
  const plan = planResources(board, files, { stripRootFolder: true });
  assert.deepEqual(plan.ambiguousPaths, ['pictures/a.png']); assert.equal(plan.matches.length, 0); assert.equal(plan.unsupported.length, 1);
  assert.throws(() => planResources(board, Array.from({ length: 501 }, () => files[0])), /500/);
});

test('invalid and disguised media headers reject, cancellation stages nothing', async () => {
  await assert.rejects(validateResourceBlob(new Blob(['<svg/>']), 'a.png'), /valid PNG/);
  await assert.rejects(validateResourceBlob(new Blob(['not sound']), 'a.mp3'), /MP3/);
  const board = boardWithReferences(); const files = [picture('root/pictures/a.png')]; const plan = planResources(board, files, { stripRootFolder: true });
  const abort = new AbortController(); abort.abort();
  await assert.rejects(prepareResources(board, files, plan, ['pictures/a.png'], { signal: abort.signal }), { name: 'AbortError' });
});

test('resource media and exact card bindings commit in one revision with raw references preserved', async () => {
  const repo = createRepository({ databaseName: `resources-${crypto.randomUUID()}` });
  try {
    const original = await repo.saveProfile(boardWithReferences()); const files = [picture('root/pictures/a.png')];
    const plan = planResources(original, files, { stripRootFolder: true }); const batch = await prepareResources(original, files, plan, ['pictures/a.png']);
    assert.equal((await repo.listMedia(original.id)).length, 0);
    const saved = await repo.attachResourceBatch(original, batch);
    assert.equal(saved.revision, original.revision + 1); assert.equal((await repo.listMedia(original.id)).length, 1);
    assert.equal(saved.placements['starter:40:core:0'].image, saved.placements['starter:24:core:0'].image);
    assert.equal(saved.placements['starter:40:core:1'].image, 'other/a.png');
    assert.equal(saved.placements['starter:40:core:0'].raw!.source, 'retained');
    assert.equal(saved.placements['starter:40:core:0'].raw!._web_source_image, 'unknown-original-field');
    assert.equal(saved.placements['starter:40:core:0'].raw!._web_source_image_1, 'pictures/a.png');
    const stale = await prepareResources(original, files, plan, ['pictures/a.png']);
    await assert.rejects(repo.attachResourceBatch(original, stale), RevisionConflictError);
    assert.equal((await repo.listMedia(original.id)).length, 1); assert.equal((await repo.loadProfile(original.id))!.revision, saved.revision);
  } finally { await repo.close(); }
});

test('failed validation, mismatched binding and canceled commits leave profile and media unchanged', async () => {
  const repo = createRepository({ databaseName: `resources-${crypto.randomUUID()}` });
  try {
    const original = await repo.saveProfile(boardWithReferences()); const files = [picture('root/pictures/a.png')];
    const plan = planResources(original, files, { stripRootFolder: true }); const batch = await prepareResources(original, files, plan, ['pictures/a.png']);
    const invalid = structuredClone(batch); invalid.media[0].sha256 = 'bad';
    await assert.rejects(repo.attachResourceBatch(original, invalid), /changed after preview/);
    const wrongPath = structuredClone(batch); wrongPath.bindings[0].sourceRef = 'other/a.png';
    await assert.rejects(repo.attachResourceBatch(original, wrongPath), /binding/);
    const abort = new AbortController(); abort.abort();
    await assert.rejects(repo.attachResourceBatch(original, batch, abort.signal), { name: 'AbortError' });
    assert.deepEqual(await repo.loadProfile(original.id), original); assert.equal((await repo.listMedia(original.id)).length, 0); assert.equal((await repo.listSnapshots(original.id)).length, 0);
  } finally { await repo.close(); }
});

test('cancellation after transaction writes are queued rolls back both bindings and media', async () => {
  const repo = createRepository({ databaseName: `resources-${crypto.randomUUID()}` });
  const originalPut = IDBObjectStore.prototype.put;
  try {
    const original = await repo.saveProfile(boardWithReferences()); const files = [picture('root/pictures/a.png')];
    const plan = planResources(original, files, { stripRootFolder: true }); const batch = await prepareResources(original, files, plan, ['pictures/a.png']);
    const abort = new AbortController();
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const result = originalPut.call(this, value, key);
      if (this.name === 'profiles' && (value as { id?: string }).id === original.id) queueMicrotask(() => abort.abort());
      return result;
    };
    await assert.rejects(repo.attachResourceBatch(original, batch, abort.signal), { name: 'AbortError' });
    assert.deepEqual(await repo.loadProfile(original.id), original);
    assert.equal((await repo.listMedia(original.id)).length, 0); assert.equal((await repo.listSnapshots(original.id)).length, 0);
  } finally { IDBObjectStore.prototype.put = originalPut; await repo.close(); }
});
