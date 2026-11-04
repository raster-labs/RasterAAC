import { type Board, type Card, type FrozenPanelItem, type GridSize, type ImportDiagnostic, type RawRow, DataValidationError, GRID_PRESETS, isGridSize, newId } from './types.ts';
import { effectiveProps, sourceId, validateBoard } from './model.ts';

export type FrozenAxis = 'horizontal' | 'vertical';
export interface FrozenConfiguration {
  grid: GridSize; displayGrid: GridSize; axis: FrozenAxis;
  enabled: boolean; active: boolean; supported: boolean;
  /** Web row-major visual dimensions. Native axis-relative counts are separate. */
  rows: number; columns: number; panelRows: number; panelColumns: number; frozenCapacity: number;
  nativeRows: number; nativeColumns: number; reason?: string;
}
export interface FrozenMigrationOptions {
  /** Native migration is opt-in: do not apply axis-relative column limits to web row-major coordinates. */
  coordinateSpace?: 'web-row-major' | 'native-axis'; defaultAxis?: FrozenAxis;
}
export interface FrozenAuthoringOptions extends FrozenMigrationOptions { acrossPresets?: boolean }

export function importFrozenPanels(rows: RawRow[], placements?: Board['placements'], diagnostics?: ImportDiagnostic[]): FrozenPanelItem[] {
  const ids = new Set<string>(); const unresolved: string[] = [];
  const items = rows.flatMap(raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new DataValidationError('Invalid frozen-panel source row.');
    const id = sourceId(raw.ZID), cardId = sourceId(raw.ZPAGESET_ID), grid = raw.ZGRID_SIZE;
    if (!id || ids.has(id) || !cardId || !isGridSize(grid)) throw new DataValidationError('Invalid or duplicate frozen-panel identity, placement reference or preset.');
    ids.add(id);
    if (placements && (!Object.hasOwn(placements, cardId) || placements[cardId].grid !== grid)) { unresolved.push(id); return []; }
    return [{ id, cardId, grid, raw }];
  });
  if (unresolved.length) diagnostics?.push({ code: 'UNRESOLVED_FROZEN_REFERENCE', message: 'Frozen-panel rows with missing or cross-preset placements were retained in source data and left inactive.', count: unresolved.length, ids: unresolved.slice(0, 50) });
  return items;
}
/** Explicit normalized rows take precedence over the immutable source archive. */
export function frozenPanelItems(board: Board, grid: GridSize = board.grid): FrozenPanelItem[] {
  return allItems(board).filter(item => item.grid === grid);
}
function allItems(board: Board): FrozenPanelItem[] { return board.frozenPanels ?? importFrozenPanels(board.raw?.tables.ZFROZENPAGESET ?? [], board.placements); }
export function materializeFrozenPanels(board: Board): Board { return board.frozenPanels !== undefined ? board : { ...board, frozenPanels: allItems(board) }; }
export function isFrozenPanelEnabled(board: Board): boolean { return board.settings.frozen_panel !== false; }
/** Native slot order compares row only. Stable ties preserve source/insertion order; disabled slots remain. */
export function frozenPanelCards(board: Board, grid: GridSize = board.grid, options: { includeHidden?: boolean } = {}): Card[] {
  const seen = new Set<string>(); const cards: Card[] = [];
  for (const item of frozenPanelItems(board, grid)) {
    const card = board.placements[item.cardId];
    if (!card || card.grid !== grid) throw new DataValidationError('Frozen panel references an unavailable placement in this preset.');
    if (!seen.has(card.id)) { seen.add(card.id); if (options.includeHidden !== false || !card.hidden) cards.push(card); }
  }
  return cards.sort((a, b) => a.row - b.row);
}
export function frozenGridConfiguration(board: Board, folderId?: string, options: { force?: boolean; axis?: FrozenAxis } = {}): FrozenConfiguration {
  const folder = folderId ? board.placements[folderId] : board.placements[board.homeId];
  if (folderId && (!folder || folder.kind !== 'folder')) throw new DataValidationError('Frozen layout requires an existing folder.');
  const grid = folder?.grid ?? board.grid;
  const displayGrid = isGridSize(folder?.extra?.gridSize) ? folder.extra.gridSize : grid;
  // A folder override is retained as source intent. Until override-aware paging
  // exists, keep the placement preset's geometry so stored columns cannot vanish.
  const base = GRID_PRESETS[grid];
  const axis = options.axis ?? (folder?.extra?.scrollType === 'horizontal' ? 'horizontal' : 'vertical');
  const enabled = isFrozenPanelEnabled(board);
  const supported = base.rows > 1 && displayGrid === grid;
  const active = supported && (!!options.force || enabled && frozenPanelItems(board, grid).length > 0);
  const rows = base.rows - (active ? 1 : 0), columns = base.columns;
  return { grid, displayGrid, axis, enabled, active, supported, rows, columns,
    panelRows: active ? 1 : 0, panelColumns: columns, frozenCapacity: active ? columns : 0,
    nativeRows: axis === 'horizontal' ? columns : rows, nativeColumns: axis === 'horizontal' ? rows : columns,
    reason: base.rows <= 1 ? 'This preset has no spare row for a frozen panel.' : displayGrid !== grid ? 'A different folder grid size suppresses the frozen panel; saved placement geometry is retained.' : undefined };
}
/**
 * Recovered migration: preserve in-range coordinates/gaps and append overflowing
 * nonfrozen placements after the existing maximum. Native disable does not undo it.
 * Web layout reserves a bottom row, so ordinary preset columns need no migration.
 */
export function migrateFrozenPanels(board: Board, options: FrozenMigrationOptions = {}): Board {
  validateBoard(board);
  if (options.coordinateSpace !== undefined && !['web-row-major', 'native-axis'].includes(options.coordinateSpace)) throw new DataValidationError('Invalid frozen coordinate space.');
  if (options.defaultAxis !== undefined && !['horizontal', 'vertical'].includes(options.defaultAxis)) throw new DataValidationError('Invalid frozen scroll axis.');
  const next = materializeFrozenPanels(board); if (!isFrozenPanelEnabled(next) || !next.frozenPanels!.length) return next;
  const grids = new Set(next.frozenPanels!.map(item => item.grid)), frozen = new Set(next.frozenPanels!.map(item => item.cardId));
  const siblings = new Map<string, Card[]>();
  for (const card of Object.values(next.placements)) if (card.parentId && grids.has(card.grid)) {
    const group = siblings.get(card.parentId) ?? []; group.push(card); siblings.set(card.parentId, group);
  }
  let placements = next.placements; let overrides = next.overrides;
  const moveOverflow = (cards: Card[], columns: number): Map<string, { row: number; col: number }> => {
    const changes = new Map<string, { row: number; col: number }>();
    const ordered = [...cards].sort((a, b) => a.row - b.row || a.col - b.col);
    let lastRow = 0, lastCol = 0;
    for (const card of ordered) {
      // For unit spans this is the recovered lexicographic anchor maximum.
      // Larger spans reserve their extent without allocating a cell bitmap.
      const row = card.row + (card.rowSpan ?? 1) - 1, col = card.col + (card.colSpan ?? 1) - 1;
      if (row > lastRow || row === lastRow && col > lastCol) { lastRow = row; lastCol = col; }
    }
    for (const card of ordered) if (card.col >= columns && !frozen.has(card.id)) {
      const width = card.colSpan ?? 1, height = card.rowSpan ?? 1;
      if (width > columns) throw new DataValidationError('A spanning card cannot fit the native frozen layout. Keep the web row-major layout or reduce its span first.');
      lastCol++; if (lastCol + width > columns) { lastRow++; lastCol = 0; }
      if (!Number.isSafeInteger(lastRow) || lastRow + height - 1 > 1_000_000) throw new DataValidationError('Frozen migration exceeds supported content coordinates.');
      changes.set(card.id, { row: lastRow, col: lastCol }); lastRow += height - 1; lastCol += width - 1;
    }
    return changes;
  };
  const columnLimit = (parentId: string) => {
    const parent = next.placements[parentId];
    const axis = parent?.extra?.scrollType === 'horizontal' ? 'horizontal' : parent?.extra?.scrollType === 'vertical' ? 'vertical' : options.defaultAxis;
    const configuration = frozenGridConfiguration(next, parentId, { axis });
    return configuration.active ? options.coordinateSpace === 'native-axis' ? configuration.nativeColumns : configuration.columns : undefined;
  };
  for (const [parentId, cards] of siblings) {
    const columns = columnLimit(parentId); if (columns === undefined) continue;
    if (!Number.isSafeInteger(columns) || columns < 1) throw new DataValidationError('Frozen migration requires a nonempty content grid.');
    for (const [id, coordinates] of moveOverflow(cards, columns)) {
      if (placements === next.placements) placements = { ...placements };
      placements[id] = { ...placements[id], ...coordinates };
    }
  }
  // Scope coordinate adaptations to the same linked occurrence; never overwrite
  // its visibility/unknown columns or mutate preserved raw source tables.
  const contexts = new Map<string, { parentId: string; linkedId: string }>(); const overrideIndices = new Map<string, number>();
  for (const [index, row] of (next.overrides ?? []).entries()) {
    const id = sourceId(row.ZPAGESET_ID), linkedId = sourceId(row.ZLINKED_PAGESET_ID), card = id ? next.placements[id] : undefined;
    if (card?.parentId && linkedId && grids.has(card.grid)) {
      contexts.set(`${linkedId}\0${card.parentId}`, { parentId: card.parentId, linkedId });
      overrideIndices.set(`${linkedId}\0${id}`, index);
    }
  }
  for (const { parentId, linkedId } of contexts.values()) {
    const columns = columnLimit(linkedId); if (columns === undefined) continue;
    const base = siblings.get(parentId) ?? [];
    for (const [id, coordinates] of moveOverflow(base.map(card => effectiveProps(next, card, linkedId)), columns)) {
      if (overrides === next.overrides) overrides = [...next.overrides ?? []];
      const index = overrideIndices.get(`${linkedId}\0${id}`);
      const row = { ...(index === undefined ? { ZPAGESET_ID: id, ZLINKED_PAGESET_ID: linkedId } : overrides![index]), ZROW_INDEX: coordinates.row, ZCOLUMN_INDEX: coordinates.col };
      if (index === undefined) overrides!.push(row); else overrides![index] = row;
    }
  }
  const result = placements === next.placements && overrides === next.overrides ? next : { ...next, placements, overrides }; validateBoard(result); return result;
}
function authoredSelection(board: Board, ids: readonly string[], acrossPresets: boolean, removing = false): Card[] {
  if (!ids.length || new Set(ids).size !== ids.length) throw new DataValidationError('Select existing cards once each.');
  const chosen = new Map<string, Card>(); const all = Object.values(board.placements);
  for (const id of ids) {
    const card = Object.hasOwn(board.placements, id) ? board.placements[id] : undefined;
    if (!card || card.parentId === null && !removing) throw new DataValidationError('Select a communication card, not a structural root.');
    if (!acrossPresets || !card.levelId) { chosen.set(id, card); continue; }
    const variants = all.filter(candidate => candidate.levelId === card.levelId && (removing || candidate.parentId !== null));
    const grids = new Set<GridSize>();
    for (const variant of variants) {
      if (grids.has(variant.grid)) throw new DataValidationError('Ambiguous cross-preset variants. Freeze this preset separately.');
      grids.add(variant.grid); chosen.set(variant.id, variant);
    }
  }
  return [...chosen.values()];
}
export function freezeCards(board: Board, ids: readonly string[], options: FrozenAuthoringOptions = {}): Board {
  validateBoard(board); const next = materializeFrozenPanels(board); const chosen = authoredSelection(next, ids, !!options.acrossPresets);
  const existing = new Set(next.frozenPanels!.map(item => item.cardId));
  const frozenPanels = [...next.frozenPanels!, ...chosen.filter(card => !existing.has(card.id)).map(card => ({ id: newId('frozen'), cardId: card.id, grid: card.grid }))];
  return migrateFrozenPanels({ ...next, frozenPanels }, options);
}
export function unfreezeCards(board: Board, ids: readonly string[], options: FrozenAuthoringOptions = {}): Board {
  validateBoard(board); const next = materializeFrozenPanels(board); const chosen = new Set(authoredSelection(next, ids, !!options.acrossPresets, true).map(card => card.id));
  return migrateFrozenPanels({ ...next, frozenPanels: next.frozenPanels!.filter(item => !chosen.has(item.cardId)) }, options);
}
export function setFrozenPanelEnabled(board: Board, enabled: boolean, options: FrozenMigrationOptions = {}): Board {
  if (typeof enabled !== 'boolean') throw new DataValidationError('Frozen-panel visibility must be true or false.');
  validateBoard(board); const next = materializeFrozenPanels(board);
  return migrateFrozenPanels({ ...next, settings: { ...next.settings, frozen_panel: enabled } }, options);
}
