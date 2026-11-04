import { Board, Card, DataValidationError, GridSize, ImportDiagnostic, Picture, RawRow, RawTables, isGridSize, newId } from './types.ts';
import { asObject, parseAction, parseExtra, sourceId, validateBoard } from './model.ts';
import { importPhraseFolders, materializePhraseFolders } from './phrases.ts';
import { importFrozenPanels } from './frozen.ts';

function text(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined; }
function integer(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : fallback;
}
function reference(value: unknown): string | undefined {
  const id = sourceId(value); return id && id !== '0' && id !== '-1' ? id : undefined;
}
export function parseSettings(value: string | unknown): RawRow {
  let settings: unknown = value;
  if (typeof value === 'string') {
    if (value.length > 2 * 1024 * 1024) throw new DataValidationError('Settings exceed 2 MiB');
    try { settings = JSON.parse(value); } catch { throw new DataValidationError('Settings file is not valid JSON'); }
  }
  if (!asObject(settings)) throw new DataValidationError('Settings must contain a JSON object');
  return settings as RawRow;
}
export interface ImportOptions { id?: string; name?: string; sourceName?: string; sha256?: string; grid?: GridSize; language?: string; now?: string }

export function importAvazTables(tables: RawTables, settingsInput: RawRow = {}, options: ImportOptions = {}): Board {
  const settings = parseSettings(settingsInput);
  const rows = tables.ZPAGESET; const pictureRows = tables.ZPICTURE;
  if (!rows?.length || !pictureRows) throw new DataValidationError('This file does not contain a populated Android AAC page-set vocabulary (ZPAGESET/ZPICTURE). Legacy-only databases are preserved but cannot yet be activated.');
  if (rows.length > 250_000 || pictureRows.length > 100_000) throw new DataValidationError('Vocabulary exceeds import limits');
  const now = options.now ?? new Date().toISOString();
  const diagnostics: ImportDiagnostic[] = [];
  const pictures: Record<string, Picture> = Object.create(null);
  const placements: Record<string, Card> = Object.create(null);
  const roots: Board['roots'] = {}; const homeIds: Board['homeIds'] = {};
  for (const row of pictureRows) {
    const id = sourceId(row.ZID);
    if (!id || Object.hasOwn(pictures, id)) throw new DataValidationError('Missing or duplicate picture ZID');
    pictures[id] = { id, label: text(row.ZTAG_NAME) ?? '', image: text(row.ZIMAGE), color: text(row.ZCOLOR), partOfSpeech: text(row.ZPOS), raw: row };
  }
  let unknownTypes = 0; let unknownActions = 0; let missingJumpTargets = 0;
  for (const row of rows) {
    const id = sourceId(row.ZID);
    if (!id || Object.hasOwn(placements, id)) throw new DataValidationError('Missing or duplicate placement ZID');
    const grid = row.ZGRID_SIZE;
    if (!isGridSize(grid)) throw new DataValidationError(`Unsupported grid capacity on placement ${id}`);
    const pictureId = reference(row.ZPICTURE_ID); const picture = pictureId ? pictures[pictureId] : undefined;
    const extra = parseExtra(row.ZEXTRA_PROPS); const action = parseAction(row.ZACTION_TYPE, row.ZACTION_DATA);
    if (!['D', 'T', 'ROOT', 'MORPH'].includes(String(row.ZTYPE))) unknownTypes++;
    if (action.type === 'unknown') unknownActions++;
    const formsRaw = extra.custom_morphs;
    const forms = Array.isArray(formsRaw) ? formsRaw.flatMap(form => asObject(form) ? Object.values(form).filter((s): s is string => typeof s === 'string') : []) : undefined;
    placements[id] = {
      id, label: text(row.ZTAG_NAME) ?? picture?.label ?? '', kind: row.ZTYPE === 'D' ? 'folder' : 'word',
      parentId: reference(row.ZPARENT_ID) ?? null, grid, row: integer(row.ZROW_INDEX, 0), col: integer(row.ZCOLUMN_INDEX, 0),
      rowSpan: integer(row.ZROW_SIZE, 1), colSpan: integer(row.ZCOLUMN_SIZE, 1),
      pictureId, levelId: sourceId(row.ZLEVEL_ID), language: text(row.ZLANGUAGE),
      image: text(extra.imageData) ?? picture?.image, audio: text(extra.audioData),
      color: text(row.ZCOLOR) ?? picture?.color, pointer: reference(row.ZPOINTER), action,
      hidden: typeof row.ZIS_ENABLED === 'number' ? row.ZIS_ENABLED <= 0 : false,
      imageHidden: extra.isImageHidden === true, partOfSpeech: picture?.partOfSpeech, forms, extra, raw: row,
    };
  }
  const availableGrids = [...new Set(rows.map(row => row.ZGRID_SIZE as GridSize))];
  const requestedGrid = options.grid ?? (isGridSize(settings.picture_per_screen) ? settings.picture_per_screen : 40);
  const grid = availableGrids.includes(requestedGrid) ? requestedGrid : availableGrids[0];
  const language = options.language ?? text(settings.app_language) ?? placements[Object.keys(placements)[0]].language ?? 'en_in';
  const rootRows = tables.ZROOTPAGE ?? [];
  for (const entry of rootRows) {
    const capacity = entry.ZGRID_SIZE; const id = reference(entry.ZPAGESET_ID);
    if (!isGridSize(capacity) || !id || !placements[id]) continue;
    // Prefer the requested locale if several roots use the same grid size.
    if (!roots[capacity] || entry.ZLANGUAGE === language) roots[capacity] = id;
  }
  for (const card of Object.values(placements)) if (card.parentId === null && card.kind === 'folder' && !roots[card.grid]) roots[card.grid] = card.id;
  const configuredId = sourceId(settings.root_identifier);
  const configured = configuredId ? placements[configuredId] : undefined;
  if (configured?.kind === 'folder') {
    homeIds[configured.grid] = configured.id;
    if (configured.levelId) for (const card of Object.values(placements)) {
      if (card.levelId === configured.levelId && card.kind === 'folder') homeIds[card.grid] = card.id;
    }
  }
  for (const capacity of availableGrids) if (!homeIds[capacity]) {
    const root = roots[capacity];
    if (!root) throw new DataValidationError(`No structural root for grid ${capacity}`);
    homeIds[capacity] = root;
  }
  const homeId = homeIds[grid]!;
  if (!configured) diagnostics.push({ code: 'HOME_FALLBACK', message: 'Configured Home was absent; structural roots are used until a home folder is selected.' });
  if (unknownTypes) diagnostics.push({ code: 'UNKNOWN_ITEM_TYPE', message: 'Unknown source item types use the recovered TEMPLATE compatibility fallback; raw values retained.', count: unknownTypes });
  if (unknownActions) diagnostics.push({ code: 'UNKNOWN_ACTION', message: 'Unknown actions are retained and will not execute.', count: unknownActions });
  for (const card of Object.values(placements)) if (card.action?.type === 'jump' && card.action.targetId && !placements[card.action.targetId]) missingJumpTargets++;
  if (missingJumpTargets) diagnostics.push({ code: 'MISSING_JUMP_TARGET', message: 'Some explicit jump targets are missing; their raw payloads are retained.', count: missingJumpTargets });
  const folderNames = new Map((tables.ZQUICKACCESSFOLDERS ?? []).map(row => [sourceId(row.Z_FOLDER_IDENTIFIER), text(row.Z_FOLDER_NAME)]));
  const phrases = (tables.ZQUICKACCESSCONTENT ?? []).map((row, index) => ({
    // Data identifiers can repeat across quick-access rows. The source primary
    // row and index keep every phrase distinct without discarding duplicates.
    id: `phrase-${sourceId(row.Z_DATA_IDENTIFIER) ?? 'data'}-${sourceId(row.Z_PK) ?? 'row'}-${index}`,
    text: text(row.Z_QUICK_TEXT) ?? '', folderId: sourceId(row.Z_FOLDER_IDENTIFIER),
    folderName: folderNames.get(sourceId(row.Z_FOLDER_IDENTIFIER)), isDefault: row.Z_IS_DEFAULT === 1, raw: row,
  }));
  const board: Board = {
    id: options.id ?? newId('profile'), name: options.name ?? 'Imported vocabulary', language, grid, homeId, homeIds, roots, placements, pictures,
    settings, phrases, phraseFolders: importPhraseFolders(tables.ZQUICKACCESSFOLDERS ?? []), frozenPanels: importFrozenPanels(tables.ZFROZENPAGESET ?? [], placements, diagnostics), revision: 0, createdAt: now, updatedAt: now,
    source: { kind: 'avaz-sqlite', name: options.sourceName, sha256: options.sha256, importedAt: now,
      notice: 'Imported vocabulary references may require media files that are not included in the database.' },
    raw: { tables, settings }, overrides: tables.ZPAGESETOVERRIDES ?? [], diagnostics,
  };
  const normalized = materializePhraseFolders(board); validateBoard(normalized); return normalized;
}

/** Apply a separately chosen settings JSON without altering the imported original table rows. */
export function applyImportedSettings(board: Board, input: unknown): Board {
  const settings = parseSettings(input);
  if (board.raw) {
    const imported = importAvazTables(board.raw.tables, settings, { id: board.id, name: board.name, sourceName: board.source?.name, sha256: board.source?.sha256 });
    // Settings application must never replace authored cards with old source rows.
    const homeId = sourceId(settings.root_identifier);
    const grid = isGridSize(settings.picture_per_screen) ? settings.picture_per_screen : board.grid;
    const next = { ...board, settings, grid, homeIds: { ...board.homeIds, ...imported.homeIds },
      homeId: homeId && board.placements[homeId]?.grid === grid ? homeId : imported.homeIds[grid] ?? board.homeId,
      raw: { ...board.raw, settings }, updatedAt: new Date().toISOString() };
    validateBoard(next); return next;
  }
  const grid = isGridSize(settings.picture_per_screen) ? settings.picture_per_screen : board.grid;
  const requestedHome = sourceId(settings.root_identifier);
  const next = { ...board, settings, grid, homeId: requestedHome && board.placements[requestedHome]?.grid === grid ? requestedHome : board.homeIds[grid] ?? board.homeId, updatedAt: new Date().toISOString() };
  validateBoard(next); return next;
}
