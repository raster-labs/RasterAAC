import { Board, Card, CardAction, DataValidationError, FolderResolution, GRID_PRESETS, GridSize, JsonValue, RawRow, isGridSize } from './types.ts';
import { importFrozenPanels } from './frozen.ts';

export function asObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** JSON property arrays merge in encounter order. Define properties avoids __proto__ setters. */
export function parseExtra(value: unknown): RawRow {
  if (value === null || value === undefined || value === '') return {};
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { throw new DataValidationError('Invalid extra-property JSON'); }
  }
  if (!Array.isArray(parsed) || parsed.some(item => !asObject(item))) throw new DataValidationError('Extra properties must be an array of objects');
  const merged: RawRow = {};
  for (const item of parsed) for (const [key, entry] of Object.entries(item)) {
    Object.defineProperty(merged, key, { value: entry, writable: true, enumerable: true, configurable: true });
  }
  return merged;
}
export function sourceId(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (asObject(value) && typeof value.$int64 === 'string') return value.$int64;
  if (value !== null && value !== undefined) throw new DataValidationError('Invalid or unsafe source identifier');
  return undefined;
}
export function parseAction(type: unknown, data: unknown): CardAction {
  const rawType = typeof type === 'string' ? type : '';
  const rawData = (data ?? null) as JsonValue;
  if (rawType === 'jumptopage') {
    const props = parseExtra(data);
    return { type: 'jump', targetId: sourceId(props.identifier) ?? null,
      linkedPagesetId: sourceId(props.linkedPagesetId), label: typeof props.tagName === 'string' ? props.tagName : undefined,
      rawType, rawData };
  }
  if (rawType === 'youtube') {
    const props = parseExtra(data);
    const text = (key: string) => typeof props[key] === 'string' ? props[key] as string : undefined;
    return { type: 'youtube', videoId: text('videoId') ?? '', startTime: text('startTime'), endTime: text('endTime'), maxTime: text('maxTime'), rawType, rawData };
  }
  return rawType && rawType !== 'none' ? { type: 'unknown', rawType, rawData } : { type: 'none', rawType, rawData };
}

type BoardIndex = { sourceOverrides?: RawRow[]; children: Map<string, Card[]>; overrides: Map<string, RawRow>; levels: Map<string, Map<GridSize, Card>> };
const indices = new WeakMap<Record<string, Card>, BoardIndex>();
function index(board: Board): BoardIndex {
  const cached = indices.get(board.placements);
  if (cached && cached.sourceOverrides === board.overrides) return cached;
  const result: BoardIndex = { sourceOverrides: board.overrides, children: new Map(), overrides: new Map(), levels: new Map() };
  for (const card of Object.values(board.placements)) {
    const key = `${card.grid}\0${card.parentId ?? ''}`;
    const siblings = result.children.get(key) ?? []; siblings.push(card); result.children.set(key, siblings);
    if (card.levelId) { const variants = result.levels.get(card.levelId) ?? new Map(); variants.set(card.grid, card); result.levels.set(card.levelId, variants); }
  }
  for (const siblings of result.children.values()) siblings.sort((a, b) => a.row - b.row || a.col - b.col || a.id.localeCompare(b.id));
  for (const row of board.overrides ?? []) result.overrides.set(`${sourceId(row.ZLINKED_PAGESET_ID) ?? ''}\0${sourceId(row.ZPAGESET_ID) ?? ''}`, row);
  indices.set(board.placements, result); return result;
}
export function invalidateBoardIndex(board: Board): void { indices.delete(board.placements); }
export function effectiveProps(board: Board, card: Card, linkedContext?: string): Card {
  if (!linkedContext) return card;
  const override = index(board).overrides.get(`${linkedContext}\0${card.id}`);
  if (!override) return card;
  // Only these field-specific precedences were independently recovered. Keep other raw overrides.
  return { ...card,
    row: typeof override.ZROW_INDEX === 'number' ? override.ZROW_INDEX : card.row,
    col: typeof override.ZCOLUMN_INDEX === 'number' ? override.ZCOLUMN_INDEX : card.col,
    hidden: typeof override.ZIS_ENABLED === 'number' ? override.ZIS_ENABLED <= 0 : card.hidden,
  };
}
export function children(board: Board, parentId: string, grid: GridSize = board.grid, linkedContext?: string): Card[] {
  const items = index(board).children.get(`${grid}\0${parentId}`) ?? [];
  if (!linkedContext) return items.filter(card => !card.hidden);
  return items.map(card => effectiveProps(board, card, linkedContext)).filter(card => !card.hidden).sort((a, b) => a.row - b.row || a.col - b.col);
}
export function resolveFolder(board: Board, value: Card | string): FolderResolution {
  const source = typeof value === 'string' ? board.placements[value] : value;
  if (!source || source.kind !== 'folder') throw new DataValidationError('Folder does not exist');
  let current = source; const visited = new Set<string>();
  while (current.pointer) {
    if (visited.has(current.id)) throw new DataValidationError('Linked folder cycle detected');
    visited.add(current.id);
    const target = board.placements[current.pointer];
    if (!target || target.kind !== 'folder' || target.grid !== source.grid) throw new DataValidationError('Linked folder target unavailable in this grid');
    current = target;
  }
  return { sourceId: source.id, parentId: current.id, linkedContext: source.pointer ? source.id : undefined };
}
export function homeForGrid(board: Board, grid: GridSize): string {
  const explicit = board.homeIds[grid];
  if (explicit && board.placements[explicit]?.grid === grid) return explicit;
  const home = board.placements[board.homeId];
  const variant = home?.levelId ? index(board).levels.get(home.levelId)?.get(grid) : undefined;
  return variant?.id ?? board.roots[grid] ?? board.homeId;
}
export function variantForGrid(board: Board, id: string, grid: GridSize): Card | undefined {
  const card = board.placements[id];
  return card?.grid === grid ? card : card?.levelId ? index(board).levels.get(card.levelId)?.get(grid) : undefined;
}
export function search(board: Board, query: string, options: { grid?: GridSize; limit?: number; includeHidden?: boolean; foldersOnly?: boolean } = {}): Card[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];
  const grid = options.grid ?? board.grid; const prefix: Card[] = []; const others: Card[] = [];
  for (const card of Object.values(board.placements)) {
    if (card.grid !== grid || (!options.includeHidden && card.hidden) || (options.foldersOnly && card.kind !== 'folder')) continue;
    const label = card.label.toLocaleLowerCase();
    if (label.startsWith(normalized)) prefix.push(card); else if (label.includes(normalized)) others.push(card);
  }
  return [...prefix, ...others].slice(0, Math.min(Math.max(options.limit ?? 100, 1), 1000));
}
export function pathToCard(board: Board, id: string): Card[] {
  const path: Card[] = []; const seen = new Set<string>(); let card: Card | undefined = board.placements[id];
  while (card && !seen.has(card.id)) { seen.add(card.id); path.unshift(card); card = card.parentId ? board.placements[card.parentId] : undefined; }
  return path;
}
export const PALETTE: Readonly<Record<string, string>> = {
  noun: '#ffe8a3', thing: '#ffe8a3', people: '#ffd3ae', verb: '#c8eacb', verb1: '#c8eacb',
  adjective: '#c9e4ff', place: '#dfd3f4', phrases: '#f6d6e8', 'questions and time': '#e1d6f5', 'short words': '#f3e5bc',
};
export function paletteColor(token?: string): string {
  if (token && /^#[0-9a-f]{6}$/i.test(token)) return token;
  return token ? PALETTE[token] ?? '#f1f5f9' : '#f1f5f9';
}
export function classifyAudio(value: string | undefined, caption: string): { kind: 'tts' | 'file'; value: string } {
  if (!value) return { kind: 'tts', value: caption };
  const normalized = value.trim().toLowerCase();
  const file = normalized.startsWith('custom_audio') || normalized.startsWith('custom_images') || normalized.startsWith('media:') || normalized.startsWith('/') || ['.mp3', '.wav', '.m4a'].some(ext => value.includes(ext));
  return { kind: file ? 'file' : 'tts', value };
}
export function validateBoard(board: Board): void {
  const issues: string[] = [];
  const string = (value: unknown, maximum = 20000): value is string => typeof value === 'string' && value.length <= maximum;
  const optionalString = (value: unknown, maximum = 20000) => value === undefined || string(value, maximum);
  const date = (value: unknown) => string(value, 64) && Number.isFinite(Date.parse(value));
  if (!board || typeof board.id !== 'string' || !board.id || board.id.length > 256 || typeof board.name !== 'string' || board.name.length > 500 || !string(board.language, 100) || !board.language || !isGridSize(board.grid)) throw new DataValidationError('Invalid profile identity or grid');
  if (!asObject(board.placements) || !asObject(board.pictures) || !asObject(board.settings) || !asObject(board.homeIds) || !asObject(board.roots) || !Array.isArray(board.phrases)) throw new DataValidationError('Invalid profile collections');
  if (Object.keys(board.placements).length > 250_000) throw new DataValidationError('Profile exceeds 250,000 placements');
  if (Object.keys(board.pictures).length > 100_000) throw new DataValidationError('Profile exceeds 100,000 pictures');
  if (!date(board.createdAt) || !date(board.updatedAt)) issues.push('Invalid profile timestamps');
  if (board.source !== undefined) {
    const source = board.source;
    if (!asObject(source) || !['starter', 'avaz-sqlite', 'web'].includes(source.kind) || !optionalString(source.name, 1000) || !optionalString(source.notice, 20000) || !optionalString(source.sha256, 64) || source.sha256 !== undefined && !/^[a-f0-9]{64}$/i.test(source.sha256) || source.importedAt !== undefined && !date(source.importedAt)) issues.push('Invalid source metadata');
  }
  if (board.raw !== undefined && (!asObject(board.raw) || !asObject(board.raw.tables) || !asObject(board.raw.settings) || board.raw.metadata !== undefined && !asObject(board.raw.metadata) || Object.values(board.raw.tables).some(rows => !Array.isArray(rows) || rows.some(row => !asObject(row))))) issues.push('Invalid preserved source collections');
  for (const [id, picture] of Object.entries(board.pictures)) {
    if (!asObject(picture) || picture.id !== id || !id || !string(id, 256) || !string(picture.label) || !optionalString(picture.image) || !optionalString(picture.color) || !optionalString(picture.partOfSpeech) || picture.raw !== undefined && !asObject(picture.raw)) issues.push(`Invalid picture ${id}`);
    if (issues.length > 50) break;
  }
  const ownCard = (id: string) => Object.hasOwn(board.placements, id) ? board.placements[id] : undefined;
  const home = typeof board.homeId === 'string' ? ownCard(board.homeId) : undefined;
  if (!home || home.kind !== 'folder' || home.grid !== board.grid) issues.push('Configured home must be a folder in the active grid');
  if (!Number.isSafeInteger(board.revision) || board.revision < 0) issues.push('Invalid revision');
  for (const [id, card] of Object.entries(board.placements)) {
    if (!asObject(card) || card.id !== id || !id || id.length > 256 || !['word', 'folder'].includes(card.kind) || typeof card.label !== 'string' || card.label.length > 20000 || !isGridSize(card.grid)) { issues.push(`Invalid placement ${id}`); continue; }
    if (![card.row, card.col].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000) || card.col >= GRID_PRESETS[card.grid].columns) issues.push(`Invalid content coordinates ${id}`);
    if (card.parentId !== null && (typeof card.parentId !== 'string' || !ownCard(card.parentId) || ownCard(card.parentId)?.grid !== card.grid || ownCard(card.parentId)?.kind !== 'folder')) issues.push(`Missing, nonfolder or cross-grid parent ${id}`);
    if (card.pictureId && (typeof card.pictureId !== 'string' || !Object.hasOwn(board.pictures, card.pictureId))) issues.push(`Missing picture reference ${id}`);
    if (card.pointer !== undefined && (card.kind !== 'folder' || !string(card.pointer, 256) || !card.pointer || ownCard(card.pointer)?.kind !== 'folder' || ownCard(card.pointer)?.grid !== card.grid)) issues.push(`Invalid folder pointer ${id}`);
    for (const field of ['symbol', 'image', 'audio', 'color', 'partOfSpeech', 'levelId', 'language'] as const) if (!optionalString(card[field])) issues.push(`Invalid ${field} on ${id}`);
    if (card.hidden !== undefined && typeof card.hidden !== 'boolean' || card.imageHidden !== undefined && typeof card.imageHidden !== 'boolean') issues.push(`Invalid visibility on ${id}`);
    if (card.extra !== undefined && !asObject(card.extra) || card.raw !== undefined && !asObject(card.raw)) issues.push(`Invalid source properties on ${id}`);
    for (const span of [card.rowSpan, card.colSpan]) if (span !== undefined && (!Number.isSafeInteger(span) || span < 1)) issues.push(`Invalid span on ${id}`);
    if (card.forms !== undefined && (!Array.isArray(card.forms) || card.forms.some(form => typeof form !== 'string'))) issues.push(`Invalid word forms on ${id}`);
    if (card.action !== undefined) {
      const action = card.action;
      if (!asObject(action) || !['none', 'jump', 'youtube', 'unknown'].includes(action.type)) { issues.push(`Invalid action on ${id}`); continue; }
      if (!optionalString(action.rawType) || action.type === 'unknown' && !string(action.rawType)) issues.push(`Invalid action metadata on ${id}`);
      if (action.type === 'jump' && (action.targetId !== null && (!string(action.targetId, 256) || !action.targetId) || !optionalString(action.linkedPagesetId, 256) || !optionalString(action.label))) issues.push(`Invalid jump on ${id}`);
      if (action.type === 'youtube') {
        if (!string(action.videoId, 100)) issues.push(`Invalid video on ${id}`);
        for (const field of ['startTime', 'endTime', 'maxTime'] as const) {
          const value = action[field];
          if (value !== undefined && (!string(value, 64) || value !== '' && (!/^\d+(?:\.\d+)?(?::\d+(?:\.\d+)?){0,2}$/.test(value) || !Number.isFinite(value.split(':').reduce((total, part) => total * 60 + Number(part), 0))))) issues.push(`Invalid video time on ${id}`);
        }
      }
    }
    if (issues.length > 50) break;
  }
  for (const mapping of [board.homeIds, board.roots]) for (const [capacity, id] of Object.entries(mapping)) if (!isGridSize(Number(capacity)) || typeof id !== 'string' || ownCard(id)?.kind !== 'folder' || ownCard(id)?.grid !== Number(capacity)) issues.push('Invalid grid home/root mapping');
  if (board.settings.frozen_panel !== undefined && typeof board.settings.frozen_panel !== 'boolean') issues.push('Invalid frozen-panel visibility');
  let frozenRows = board.frozenPanels;
  if (frozenRows === undefined && Array.isArray(board.raw?.tables?.ZFROZENPAGESET)) {
    try { frozenRows = importFrozenPanels(board.raw.tables.ZFROZENPAGESET, board.placements); }
    catch { issues.push('Invalid preserved frozen-panel rows'); }
  }
  if (frozenRows !== undefined) {
    if (!Array.isArray(frozenRows) || frozenRows.length > 250000) issues.push('Invalid frozen-panel collection');
    else {
      const ids = new Set<string>();
      for (const item of frozenRows) {
        if (!asObject(item) || !string(item.id, 256) || !item.id || ids.has(item.id) || !string(item.cardId, 256) || !item.cardId || !isGridSize(item.grid) || ownCard(item.cardId)?.grid !== item.grid || item.raw !== undefined && !asObject(item.raw)) issues.push('Invalid frozen-panel identity or placement reference');
        else ids.add(item.id);
        if (issues.length > 50) break;
      }
    }
  }
  if (board.overrides !== undefined && !Array.isArray(board.overrides)) issues.push('Invalid linked overrides collection');
  else for (const override of board.overrides ?? []) {
    if (!asObject(override)) { issues.push('Invalid linked override'); continue; }
    let placementId: string | undefined; let linkedId: string | undefined;
    try { placementId = sourceId(override.ZPAGESET_ID); linkedId = sourceId(override.ZLINKED_PAGESET_ID); } catch { issues.push('Invalid override placement/link identifier'); }
    const placement = placementId ? ownCard(placementId) : undefined;
    if (!placement) issues.push('Missing override placement');
    if (linkedId && (ownCard(linkedId)?.kind !== 'folder' || ownCard(linkedId)?.grid !== placement?.grid)) issues.push('Invalid override linked folder');
    // Nullable source columns mean "inherit". Invalid numeric values must not create an invisible slot.
    for (const key of ['ZROW_INDEX', 'ZCOLUMN_INDEX', 'ZIS_ENABLED'] as const) {
      const value = override[key];
      if (value !== undefined && value !== null && (typeof value !== 'number' || !Number.isSafeInteger(value))) issues.push(`Invalid override ${key}`);
    }
    if (typeof override.ZROW_INDEX === 'number' && override.ZROW_INDEX < 0) issues.push('Negative override row');
    if (typeof override.ZCOLUMN_INDEX === 'number' && (override.ZCOLUMN_INDEX < 0 || placement && isGridSize(placement.grid) && override.ZCOLUMN_INDEX >= GRID_PRESETS[placement.grid].columns)) issues.push('Invalid override column');
    if (issues.length > 50) break;
  }
  const phraseFolderIds = new Set<string>();
  if (board.phraseFolders !== undefined) {
    if (!Array.isArray(board.phraseFolders) || board.phraseFolders.length > 10000) issues.push('Invalid phrase folders collection');
    else for (const folder of board.phraseFolders) {
      if (!asObject(folder) || !string(folder.id, 256) || !folder.id || phraseFolderIds.has(folder.id) || !string(folder.name) || folder.isDefault !== undefined && typeof folder.isDefault !== 'boolean' || folder.raw !== undefined && !asObject(folder.raw)) issues.push('Invalid phrase folder');
      else phraseFolderIds.add(folder.id);
    }
  }
  const preferredPhraseFolder = board.settings.web_phrase_folder_id;
  if (preferredPhraseFolder !== undefined && (!string(preferredPhraseFolder, 256) || !preferredPhraseFolder || board.phraseFolders !== undefined && !phraseFolderIds.has(preferredPhraseFolder))) issues.push('Invalid preferred phrase folder');
  const phraseIds = new Set<string>();
  for (const phrase of board.phrases) {
    if (!asObject(phrase) || !string(phrase.id, 256) || !phrase.id || phraseIds.has(phrase.id) || !string(phrase.text) || !optionalString(phrase.folderId, 256) || phrase.folderId !== undefined && (!phrase.folderId || board.phraseFolders !== undefined && !phraseFolderIds.has(phrase.folderId)) || !optionalString(phrase.folderName) || phrase.isDefault !== undefined && typeof phrase.isDefault !== 'boolean' || phrase.raw !== undefined && !asObject(phrase.raw)) issues.push('Invalid saved phrase');
    else phraseIds.add(phrase.id);
  }
  if (board.history !== undefined && (!Array.isArray(board.history) || board.history.some(entry => !asObject(entry) || !string(entry.id, 256) || !string(entry.text) || !date(entry.createdAt)))) issues.push('Invalid communication history');
  if (board.diagnostics !== undefined && (!Array.isArray(board.diagnostics) || board.diagnostics.some(item => !asObject(item) || !string(item.code, 256) || !string(item.message) || item.count !== undefined && (!Number.isSafeInteger(item.count) || item.count < 0) || item.ids !== undefined && (!Array.isArray(item.ids) || item.ids.some(id => !string(id, 256)))))) issues.push('Invalid import diagnostics');
  // Linear traversal; never recurse over a user-controlled hierarchy.
  const completed = new Set<string>();
  for (const id of Object.keys(board.placements)) {
    const chain = new Set<string>(); let cursor: string | null = id;
    while (cursor && !completed.has(cursor)) {
      if (chain.has(cursor)) { issues.push(`Parent cycle at ${cursor}`); break; }
      chain.add(cursor); cursor = board.placements[cursor]?.parentId ?? null;
    }
    for (const visited of chain) completed.add(visited);
    if (issues.length > 50) break;
  }
  if (issues.length) throw new DataValidationError(issues);
}
