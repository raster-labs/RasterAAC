import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile, validateBoard, GRID_SIZES, children, resolveFolder, homeForGrid, search, parseExtra, parseAction, importAvazTables, applyImportedSettings, exportBackup, parseBackup, sha256, encodeBase64, DataValidationError, effectiveProps } from '../src/index.ts';
import { sourceFixture, sourceSettings } from './fixture.ts';

test('starter is original, all 12 presets retain stable identities and unique positions', () => {
  const board = createStarterProfile(); validateBoard(board);
  assert.equal(Object.keys(board.homeIds).length, 12);
  assert.match(board.source!.notice!, /Raster Voice starter pack/);
  assert.doesNotMatch(board.source!.notice!, /avaz|pixie/i);
  for (const grid of GRID_SIZES) {
    validateBoard({ ...board, grid, homeId: homeForGrid(board, grid) });
    const rows = Object.values(board.placements).filter(card => card.grid === grid);
    assert.ok(rows.filter(card => card.kind === 'word').length >= 150);
    const positions = rows.map(card => `${card.parentId}/${card.row}/${card.col}`);
    assert.equal(new Set(positions).size, positions.length);
    const linked = resolveFolder(board, `starter:${grid}:clothes:colors-link`);
    assert.equal(linked.parentId, `starter:${grid}:colors`);
    assert.equal(children(board, linked.parentId, grid, linked.linkedContext).length, 12);
  }
});

test('Avaz adapter joins on ZID, keeps raw data and resolves configured Home across presets', () => {
  const tables = sourceFixture(); const board = importAvazTables(tables, sourceSettings);
  assert.equal(board.homeId, '100'); assert.equal(board.roots[40], '10'); assert.equal(homeForGrid(board, 24), '101');
  assert.equal(board.placements['201'].pictureId, '700'); assert.equal(board.placements['201'].row, 7);
  assert.equal(board.placements['201'].color, 'noun'); assert.equal(board.placements['202'].label, '');
  assert.equal(board.placements['201'].audio, 'custom_audio/blue.mp3');
  assert.deepEqual(board.placements['201'].extra?.unknown, { retain: true });
  assert.deepEqual(board.raw?.tables, tables); assert.deepEqual(board.settings.future_setting, ['retained']);
  assert.equal(board.phrases[0].folderName, 'Useful'); assert.equal(board.placements['203'].action?.type, 'jump');
  assert.equal(search(board, 'blue')[0].id, '201');
});

test('linked folder keeps alias context and scoped overrides without changing source cards', () => {
  const board = importAvazTables(sourceFixture(), sourceSettings); const link = resolveFolder(board, '301');
  assert.deepEqual(link, { sourceId: '301', parentId: '200', linkedContext: '301' });
  assert.equal(children(board, '200').length, 2);
  assert.equal(children(board, link.parentId, 40, link.linkedContext).length, 3);
  assert.equal(effectiveProps(board, board.placements['201'], '301').col, 4);
  assert.equal(board.placements['201'].col, 0);
  const changed = { ...board, overrides: [{ ZPAGESET_ID: 201, ZLINKED_PAGESET_ID: 301, ZCOLUMN_INDEX: 5 }] };
  assert.equal(effectiveProps(changed, changed.placements['201'], '301').col, 5);
  assert.equal(effectiveProps(board, board.placements['201'], 'different').col, 0);
});

test('linked overrides reject invalid coordinates and enablement without erasing nullable inheritance', () => {
  const board = importAvazTables(sourceFixture(), sourceSettings);
  for (const patch of [{ ZROW_INDEX: -1 }, { ZCOLUMN_INDEX: 8 }, { ZROW_INDEX: Infinity }, { ZIS_ENABLED: true }]) {
    assert.throws(() => validateBoard({ ...board, overrides: [{ ZPAGESET_ID: 201, ZLINKED_PAGESET_ID: 301, ...patch }] as never }), /override/i);
  }
  validateBoard({ ...board, overrides: [{ ZPAGESET_ID: 201, ZLINKED_PAGESET_ID: 301, ZROW_INDEX: null, ZCOLUMN_INDEX: null, ZIS_ENABLED: null }] });
});

test('unsafe source graphs reject and missing jump targets remain inert diagnostics', () => {
  const missing = sourceFixture(); missing.ZPAGESET[1].ZPARENT_ID = 999;
  assert.throws(() => importAvazTables(missing, sourceSettings), DataValidationError);
  const wrongJoin = sourceFixture(); wrongJoin.ZPAGESET[5].ZPICTURE_ID = 1;
  assert.throws(() => importAvazTables(wrongJoin, sourceSettings), /Missing picture/);
  const cycle = sourceFixture(); cycle.ZPAGESET[0].ZPARENT_ID = 100;
  assert.throws(() => importAvazTables(cycle, sourceSettings), /Parent cycle/);
  const pointer = sourceFixture(); pointer.ZPAGESET[2].ZPOINTER = 301;
  const board = importAvazTables(pointer, sourceSettings);
  assert.throws(() => resolveFolder(board, '301'), /cycle/);
  const unknown = sourceFixture(); unknown.ZPAGESET[7].ZACTION_DATA = '[{"identifier":999}]';
  assert.ok(importAvazTables(unknown, sourceSettings).diagnostics?.some(row => row.code === 'MISSING_JUMP_TARGET'));
});

test('property arrays are ordered, prototype-safe and unknown action payloads are retained', () => {
  const props = parseExtra('[{"a":1},{"a":2,"__proto__":{"polluted":true}}]');
  assert.equal(props.a, 2); assert.equal(Object.getPrototypeOf(props), Object.prototype);
  assert.equal(({} as Record<string, unknown>).polluted, undefined); assert.ok(Object.hasOwn(props, '__proto__'));
  assert.throws(() => parseExtra('{"wrong":"container"}'), DataValidationError);
  assert.deepEqual(parseAction('future-action', 'opaque'), { type: 'unknown', rawType: 'future-action', rawData: 'opaque' });
});

test('settings changes retain authored cards and every unrecognized source key', () => {
  const board = importAvazTables(sourceFixture(), sourceSettings);
  const authored = { ...board, placements: { ...board.placements, '201': { ...board.placements['201'], label: 'edited blue' } } };
  const changed = applyImportedSettings(authored, { ...sourceSettings, picture_per_screen: 24, future_setting: ['new'] });
  assert.equal(changed.homeId, '101'); assert.equal(changed.placements['201'].label, 'edited blue');
  assert.equal(changed.raw?.tables.ZPAGESET[5].ZTAG_NAME, 'blue'); assert.deepEqual(changed.settings.future_setting, ['new']);
});

test('repeated source phrase identifiers retain distinct rows and original identifiers', () => {
  const tables = sourceFixture(); tables.ZQUICKACCESSCONTENT.push({ ...tables.ZQUICKACCESSCONTENT[0], Z_PK: 2, Z_QUICK_TEXT: 'Another phrase' });
  const board = importAvazTables(tables, sourceSettings);
  assert.equal(board.phrases.length, 2); assert.notEqual(board.phrases[0].id, board.phrases[1].id);
  assert.equal(board.phrases[0].raw?.Z_DATA_IDENTIFIER, board.phrases[1].raw?.Z_DATA_IDENTIFIER);
});

test('versioned backup round-trip preserves raw unknown fields and validates hashes', async () => {
  const board = importAvazTables(sourceFixture(), sourceSettings);
  const bytes = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const media = [{ id: 'example', mime: 'image/png', bytes: bytes.length, base64: encodeBase64(bytes), sha256: await sha256(bytes) }];
  const text = await exportBackup(board, media); const restored = await parseBackup(text);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.profile)), JSON.parse(JSON.stringify(board)));
  assert.equal(restored.media[0].sha256, media[0].sha256);
  const modified = JSON.parse(text); modified.profile.name = 'tampered';
  await assert.rejects(parseBackup(JSON.stringify(modified)), /integrity/);
  modified.schemaVersion = 99; await assert.rejects(parseBackup(JSON.stringify(modified)), /schema/);
  await assert.rejects(exportBackup(board, [{ ...media[0], sha256: 'bad' }]), /integrity/);
  await assert.rejects(exportBackup(board, [media[0], media[0]]), /duplicate/);
});

test('well-checksummed backups reject malformed runtime-consumed metadata before activation', async () => {
  const base = createStarterProfile(); const wordId = 'starter:40:core:0';
  const cases: [string, (value: any) => void][] = [
    ['linked override identifier', b => { b.overrides = [{ ZLINKED_PAGESET_ID: { unexpected: true }, ZPAGESET_ID: wordId, ZROW_INDEX: 0 }]; }],
    ['placement override identifier', b => { b.overrides = [{ ZLINKED_PAGESET_ID: null, ZPAGESET_ID: { unexpected: true } }]; }],
    ['phrase folder name', b => { b.phrases[0].folderName = { unsafe: true }; }],
    ['phrase folder identifier', b => { b.phrases[0].folderId = []; }],
    ['source notice', b => { b.source.notice = { unsafe: true }; }],
    ['source kind', b => { b.source.kind = []; }],
    ['source timestamp', b => { b.source.importedAt = 'invalid-date'; }],
    ['profile timestamp', b => { b.createdAt = {}; }],
    ['language', b => { b.language = {}; }],
    ['picture', b => { b.pictures[b.placements[wordId].pictureId].label = {}; }],
    ['visibility', b => { b.placements[wordId].hidden = { unsafe: true }; }],
    ['video time', b => { b.placements[wordId].action = { type: 'youtube', videoId: 'abcdefghijk', startTime: { unsafe: true } }; }],
    ['jump context', b => { b.placements[wordId].action = { type: 'jump', targetId: null, linkedPagesetId: {} }; }],
    ['roots', b => { b.roots['8'] = {}; }],
    ['diagnostics', b => { b.diagnostics = [{ code: 'TEST', message: {} }]; }],
  ];
  for (const [name, mutate] of cases) {
    const profile = structuredClone(base); mutate(profile);
    assert.throws(() => validateBoard(profile), DataValidationError, name);
    await assert.rejects(exportBackup(profile), DataValidationError, name);
    const payload = { format: 'aac-web-backup', schemaVersion: 1, createdAt: new Date().toISOString(), profile, media: [] };
    const content = JSON.stringify({ ...payload, sha256: await sha256(JSON.stringify(payload)) });
    await assert.rejects(parseBackup(content), DataValidationError, name);
  }
});
