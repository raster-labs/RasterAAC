import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { type Board, GRID_SIZES, appendFolderPack, createFolderPack, createStarterProfile, effectiveProps, exportBackup, freezeCards, frozenGridConfiguration, frozenPanelCards, frozenPanelItems, importAvazTables, isFrozenPanelEnabled, migrateFrozenPanels, parseBackup, setFrozenPanelEnabled, sha256, unfreezeCards, validateBoard } from '../src/index.ts';
import { sourceFixture, sourceSettings } from './fixture.ts';
import { createRepository, RevisionConflictError } from '../../../apps/web/src/data/repository.ts';

function source(): Board {
  const tables = sourceFixture();
  tables.ZPAGESET.find(row => row.ZID === 202)!.ZROW_INDEX = 1;
  tables.ZFROZENPAGESET = [
    { Z_PK: 1, ZID: 900, ZPAGESET_ID: 202, ZGRID_SIZE: 40, ZROW_INDEX: 99, ZCOLUMN_INDEX: 99, FUTURE_PIN: { retained: true } },
    { Z_PK: 2, ZID: 901, ZPAGESET_ID: 201, ZGRID_SIZE: 40, ZEXTRA1: 'source-only' },
    { Z_PK: 3, ZID: 902, ZPAGESET_ID: 203, ZGRID_SIZE: 40 },
    { Z_PK: 4, ZID: 903, ZPAGESET_ID: 202, ZGRID_SIZE: 40 },
  ];
  return importAvazTables(tables, sourceSettings);
}

test('source frozen rows retain independent identity/raw geometry; hidden slots and repeated references stay stable', async () => {
  const board = source(); assert.equal(board.frozenPanels!.length, 4);
  assert.deepEqual(frozenPanelCards(board).map(card => card.id), ['203', '202', '201']);
  assert.equal(frozenPanelCards(board)[1].hidden, true); assert.equal(frozenPanelCards(board)[1].row, 1);
  assert.deepEqual(frozenPanelCards(board, 40, { includeHidden: false }).map(card => card.id), ['203', '201']);
  assert.equal(board.frozenPanels![0].raw!.ZROW_INDEX, 99); assert.equal(board.frozenPanels![0].id, '900');
  const restored = (await parseBackup(await exportBackup(board))).profile;
  assert.deepEqual(restored.frozenPanels, board.frozenPanels); assert.deepEqual(restored.raw, board.raw);
  const oldBackup = structuredClone(board); delete oldBackup.frozenPanels;
  assert.deepEqual(frozenPanelItems(oldBackup), board.frozenPanels);
  const cleared = unfreezeCards(oldBackup, ['201', '202', '203']); assert.deepEqual(cleared.frozenPanels, []);
  assert.equal(cleared.raw!.tables.ZFROZENPAGESET.length, 4);
  assert.deepEqual(frozenPanelItems((await parseBackup(await exportBackup(cleared))).profile), []);
});

test('unresolved native frozen references remain archived with diagnostics, never hide another preset', () => {
  const tables = sourceFixture(); tables.ZFROZENPAGESET = [
    { ZID: 1, ZPAGESET_ID: 9999, ZGRID_SIZE: 40 }, { ZID: 2, ZPAGESET_ID: 201, ZGRID_SIZE: 24 },
  ];
  const board = importAvazTables(tables, sourceSettings); validateBoard(board);
  assert.deepEqual(board.frozenPanels, []); assert.equal(board.raw!.tables.ZFROZENPAGESET.length, 2);
  assert.equal(board.diagnostics!.find(row => row.code === 'UNRESOLVED_FROZEN_REFERENCE')!.count, 2);
  assert.deepEqual(frozenPanelCards(board), []); assert.equal(frozenGridConfiguration(board).active, false);
});

test('imported structural-root pins can be removed without inventing new root pin authoring or deleting raw evidence', async () => {
  const tables = sourceFixture(); tables.ZFROZENPAGESET = [{ ZID: 901, ZPAGESET_ID: 10, ZGRID_SIZE: 40, FUTURE: 'keep' }];
  const board = importAvazTables(tables, sourceSettings); assert.equal(frozenPanelCards(board)[0].parentId, null);
  assert.throws(() => freezeCards(board, ['10']), /structural root/);
  const changed = unfreezeCards(board, ['10']); assert.deepEqual(changed.frozenPanels, []);
  assert.equal(changed.placements, board.placements); assert.equal(changed.raw, board.raw);
  assert.deepEqual(frozenPanelItems((await parseBackup(await exportBackup(changed))).profile), []);
  assert.equal(board.frozenPanels!.length, 1);
});

test('web bottom-strip geometry never silently applies native axis-relative coordinate limits', () => {
  const board = source(); const vertical = frozenGridConfiguration(board, '200'), horizontal = frozenGridConfiguration(board, '200', { axis: 'horizontal' });
  assert.equal(isFrozenPanelEnabled(board), true);
  assert.deepEqual([vertical.rows, vertical.columns, vertical.frozenCapacity, vertical.nativeRows, vertical.nativeColumns], [4, 8, 8, 4, 8]);
  assert.deepEqual([horizontal.rows, horizontal.columns, horizontal.nativeRows, horizontal.nativeColumns], [4, 8, 8, 4]);
  const authored = freezeCards(createStarterProfile(), ['starter:40:core:0'], { acrossPresets: true });
  for (const grid of GRID_SIZES) {
    const home = authored.homeIds[grid]!; const geometry = frozenGridConfiguration(authored, home);
    assert.ok(geometry.rows > 0 && geometry.columns > 0);
    assert.equal(geometry.active, ![1, 2, 3].includes(grid));
  }
  const different = { ...board, placements: { ...board.placements, '200': { ...board.placements['200'], extra: { gridSize: 24 } } } };
  const config = frozenGridConfiguration(different, '200'); assert.equal(config.active, false); assert.equal(config.supported, false);
  assert.deepEqual([config.rows, config.columns, config.displayGrid], [5, 8, 24]);
  assert.deepEqual(migrateFrozenPanels(different).placements, different.placements, 'A differing source override must not clip or silently remap saved columns');
  assert.deepEqual(migrateFrozenPanels(board).placements, board.placements);
});

test('authored freeze/unfreeze is per preset unless requested, keeps source geometry, and rejects ambiguous variants', () => {
  const original = createStarterProfile(); const first = freezeCards(original, ['starter:40:core:0']);
  assert.equal(first.frozenPanels!.length, 1); assert.equal(frozenPanelItems(first, 24).length, 0);
  const all = freezeCards(first, ['starter:40:core:0'], { acrossPresets: true });
  assert.equal(all.frozenPanels!.length, 12); assert.equal(all.placements, original.placements);
  const oneRemoved = unfreezeCards(all, ['starter:40:core:0']); assert.equal(oneRemoved.frozenPanels!.length, 11);
  assert.equal(unfreezeCards(all, ['starter:40:core:0'], { acrossPresets: true }).frozenPanels!.length, 0);
  const again = freezeCards(first, ['starter:40:core:0']); assert.equal(again.frozenPanels![0].id, first.frozenPanels![0].id);
  const duplicate = { ...original, placements: { ...original.placements, duplicate: { ...original.placements['starter:40:core:0'], id: 'duplicate' } } };
  assert.throws(() => freezeCards(duplicate, ['starter:40:core:0'], { acrossPresets: true }), /Ambiguous/);
  assert.throws(() => freezeCards(original, ['missing']), /communication card/);
  assert.throws(() => freezeCards(original, [original.roots[40]!]), /structural root/);
});

test('explicit native-axis migration appends only overflow after max, skips frozen IDs and retains gaps/metadata', () => {
  let board = source(); board = { ...board, frozenPanels: board.frozenPanels!.filter(item => item.cardId === '201'), overrides: [],
    placements: { ...board.placements,
      '200': { ...board.placements['200'], extra: { ...board.placements['200'].extra, scrollType: 'horizontal' } },
      '201': { ...board.placements['201'], row: 4, col: 7 },
      '202': { ...board.placements['202'], row: 1, col: 4 },
      '203': { ...board.placements['203'], row: 9, col: 2 },
      overflow: { ...board.placements['202'], id: 'overflow', row: 2, col: 5 },
    } };
  const before = structuredClone(board); const web = migrateFrozenPanels(board); assert.deepEqual(web.placements, board.placements);
  const moved = migrateFrozenPanels(board, { coordinateSpace: 'native-axis' });
  assert.deepEqual([moved.placements['202'].row, moved.placements['202'].col], [9, 3]);
  assert.deepEqual([moved.placements.overflow.row, moved.placements.overflow.col], [10, 0]);
  assert.deepEqual(moved.placements['201'], board.placements['201']); assert.equal(moved.placements['203'], board.placements['203']);
  assert.equal(moved.placements['202'].hidden, true); assert.deepEqual(moved.raw, before.raw); assert.equal(JSON.stringify(board), JSON.stringify(before));
  assert.deepEqual(setFrozenPanelEnabled(moved, false).placements, moved.placements);
  assert.deepEqual(migrateFrozenPanels(moved, { coordinateSpace: 'native-axis' }).placements, moved.placements);
});

test('native-axis scoped override adaptation preserves unknown/visibility fields and rejects impossible spans atomically', () => {
  let board = source(); board = { ...board, frozenPanels: board.frozenPanels!.filter(item => item.cardId === '203'),
    placements: { ...board.placements, '301': { ...board.placements['301'], extra: { scrollType: 'horizontal' } } },
    overrides: [{ ZPAGESET_ID: 201, ZLINKED_PAGESET_ID: 301, ZROW_INDEX: 0, ZCOLUMN_INDEX: 6, ZIS_ENABLED: 0, FUTURE: 'retained' }] };
  const moved = migrateFrozenPanels(board, { coordinateSpace: 'native-axis' }); const view = effectiveProps(moved, moved.placements['201'], '301');
  assert.ok(view.col < 4); assert.equal(view.hidden, true); assert.equal(moved.overrides![0].FUTURE, 'retained');
  assert.deepEqual(moved.placements, board.placements); assert.deepEqual(moved.raw, board.raw);
  const spanning = { ...board, placements: { ...board.placements, '201': { ...board.placements['201'], colSpan: 5 } } };
  assert.throws(() => migrateFrozenPanels(spanning, { coordinateSpace: 'native-axis' }), /spanning card/);
  assert.equal(spanning.placements['201'].colSpan, 5); assert.deepEqual(spanning.overrides, board.overrides);
  const enormous = { ...board, placements: { ...board.placements, '202': { ...board.placements['202'], rowSpan: Number.MAX_SAFE_INTEGER } } };
  assert.throws(() => migrateFrozenPanels(enormous, { coordinateSpace: 'native-axis' }), /coordinates/);
});

test('folder transfer remaps included frozen memberships and raw evidence without unrelated global content', async () => {
  const original = freezeCards(source(), ['100']); const pack = createFolderPack(original, '300');
  assert.equal(pack.frozenPanels!.some(item => item.cardId === '100'), false); assert.equal(pack.raw, undefined);
  assert.ok(pack.frozenPanels!.some(item => item.cardId === '201'));
  const target = setFrozenPanelEnabled(freezeCards(createStarterProfile(), ['starter:40:core:0']), false);
  const append = appendFolderPack(target, pack, target.homeId, { namespace: 'frozen-transfer' });
  assert.equal(append.board.settings.frozen_panel, false); assert.equal(append.board.frozenPanels!.length, pack.frozenPanels!.length + 1);
  const copied = append.board.frozenPanels!.find(item => item.cardId === append.cardIds['201'])!;
  assert.notEqual(copied.id, pack.frozenPanels!.find(item => item.cardId === '201')!.id); assert.equal(copied.raw!.ZPAGESET_ID, 201);
  const restored = (await parseBackup(await exportBackup(append.board))).profile;
  assert.deepEqual(restored.frozenPanels, append.board.frozenPanels); assert.deepEqual(frozenPanelCards(restored).map(card => card.id), frozenPanelCards(append.board).map(card => card.id));
});

test('malformed normalized frozen metadata never commits, even with valid checksums; revision conflicts preserve both profiles', async () => {
  const repo = createRepository({ databaseName: `frozen-${crypto.randomUUID()}` });
  try {
    const first = await repo.saveProfile(source()), other = await repo.saveProfile(createStarterProfile('Other'));
    const changed = await repo.saveProfile(unfreezeCards(first, ['201'])); assert.equal(changed.revision, first.revision + 1);
    await assert.rejects(repo.saveProfile(setFrozenPanelEnabled(first, false)), RevisionConflictError);
    const invalid = [null, {}, [{ id: {}, cardId: '201', grid: 40 }], [{ id: 'bad', cardId: 'absent', grid: 40 }], [{ id: 'bad', cardId: '201', grid: 24 }], [{ id: 'bad', cardId: '201', grid: 40, raw: [] }], [changed.frozenPanels![0], changed.frozenPanels![0]]];
    for (const frozenPanels of invalid) {
      const malformed = { ...changed, frozenPanels } as Board;
      await assert.rejects(repo.saveProfile(malformed), /frozen/i);
      const body = { format: 'aac-web-backup', schemaVersion: 1, createdAt: new Date().toISOString(), profile: malformed, media: [] };
      await assert.rejects(parseBackup(JSON.stringify({ ...body, sha256: await sha256(JSON.stringify(body)) })), /frozen/i);
    }
    await assert.rejects(repo.saveProfile({ ...changed, settings: { ...changed.settings, frozen_panel: {} } }), /visibility/);
    assert.deepEqual(await repo.loadProfile(first.id), changed); assert.deepEqual(await repo.loadProfile(other.id), other);
  } finally { await repo.close(); }
});
