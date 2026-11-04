import { type Board, type Card, type RawRow, DataValidationError, GRID_PRESETS, newId } from './types.ts';
import { asObject, sourceId, validateBoard } from './model.ts';
import { starterSettings } from './starter.ts';
import { frozenPanelItems, isFrozenPanelEnabled, materializeFrozenPanels, migrateFrozenPanels } from './frozen.ts';

export interface FolderClosure {
  folderId: string;
  cardIds: Set<string>;
  descendantCount: number;
  dependencyCount: number;
  mediaIds: string[];
}
export interface FolderAppend {
  board: Board;
  rootId: string;
  cardIds: Record<string, string>;
  pictureIds: Record<string, string>;
  mediaIds: Record<string, string>;
}

/** A folder pack uses a wrapper Home so a linked entry remains usable when opened alone. */
export function folderPackEntry(board: Board): string {
  const marker = board.settings.web_folder_pack;
  if (marker === undefined) return board.homeId;
  if (!asObject(marker) || marker.version !== 1 || typeof marker.folderId !== 'string') throw new DataValidationError('Invalid folder-pack entry.');
  return marker.folderId;
}

export function folderClosure(board: Board, folderId: string): FolderClosure {
  const entry = board.placements[folderId];
  if (!entry || entry.kind !== 'folder' || entry.grid !== board.grid) throw new DataValidationError('Choose a folder in the active grid.');
  const children = new Map<string, string[]>();
  for (const card of Object.values(board.placements)) {
    if (card.grid !== board.grid || card.parentId === null) continue;
    const list = children.get(card.parentId) ?? []; list.push(card.id); children.set(card.parentId, list);
  }
  const subtree = new Set<string>(); const pending = [folderId];
  while (pending.length) { const id = pending.pop()!; if (subtree.has(id)) continue; subtree.add(id); for (const child of children.get(id) ?? []) pending.push(child); }
  const cardIds = new Set<string>(); for (const id of subtree) pending.push(id);
  const resolved = new Map<string, string>();
  const resolvedTarget = (id: string): string => {
    const chain = new Set<string>(); let cursor = id;
    while (!resolved.has(cursor)) {
      const card = board.placements[cursor];
      if (!card || card.kind !== 'folder' || card.grid !== board.grid) throw new DataValidationError('A linked folder or jump target is missing or belongs to another grid.');
      if (chain.has(cursor)) throw new DataValidationError('Linked folder cycle detected.');
      chain.add(cursor);
      if (!card.pointer) { resolved.set(cursor, cursor); break; }
      cursor = card.pointer;
    }
    const target = resolved.get(cursor)!; for (const item of chain) resolved.set(item, target); return target;
  };
  const requiredFolder = (id: string) => {
    resolvedTarget(id); pending.push(id);
  };
  while (pending.length) {
    const id = pending.pop()!; if (cardIds.has(id)) continue;
    const card = board.placements[id]; cardIds.add(id); for (const child of children.get(id) ?? []) pending.push(child);
    if (card.pointer) requiredFolder(card.pointer);
    if (card.action?.type === 'jump') {
      if (card.action.targetId !== null) requiredFolder(card.action.targetId);
      if (card.action.linkedPagesetId) {
        requiredFolder(card.action.linkedPagesetId);
        if (card.action.targetId && resolvedTarget(card.action.linkedPagesetId) !== resolvedTarget(card.action.targetId)) throw new DataValidationError('A jump has a linked context that does not resolve to its destination.');
      }
    }
  }
  const media = new Set<string>();
  const addMedia = (value: unknown) => { if (typeof value === 'string' && value.startsWith('media:') && value.length > 6) media.add(value.slice(6)); };
  for (const id of cardIds) {
    const card = board.placements[id]; addMedia(card.image); addMedia(card.audio);
    addMedia(card.extra?.imageData); addMedia(card.extra?.audioData);
    if (card.pictureId) addMedia(board.pictures[card.pictureId]?.image);
  }
  return { folderId, cardIds, descendantCount: subtree.size, dependencyCount: cardIds.size - subtree.size, mediaIds: [...media] };
}

/** No source-wide raw tables, settings, history, phrases, account IDs or sync metadata. */
export function createFolderPack(source: Board, folderId: string): Board {
  validateBoard(source);
  const closure = folderClosure(source, folderId);
  let wrapper = newId('folder-home'); while (Object.hasOwn(source.placements, wrapper)) wrapper = newId('folder-home');
  const placements: Board['placements'] = Object.create(null); const pictures: Board['pictures'] = Object.create(null);
  const now = new Date().toISOString(); const label = source.placements[folderId].label || 'Shared folder';
  placements[wrapper] = { id: wrapper, label, kind: 'folder', parentId: null, grid: source.grid, row: 0, col: 0, symbol: '📁' };
  for (const id of closure.cardIds) {
    const card = structuredClone(source.placements[id]);
    if (id === folderId) { card.parentId = wrapper; card.row = 0; card.col = 0; card.hidden = false; }
    else if (card.parentId && !closure.cardIds.has(card.parentId)) card.parentId = null;
    placements[id] = card;
    if (card.pictureId) pictures[card.pictureId] = structuredClone(source.pictures[card.pictureId]);
  }
  const overrides = (source.overrides ?? []).filter(row => {
    const id = sourceId(row.ZPAGESET_ID); const linked = sourceId(row.ZLINKED_PAGESET_ID);
    return !!id && closure.cardIds.has(id) && (!linked || closure.cardIds.has(linked));
  }).map(row => structuredClone(row));
  const originalEntry = source.placements[folderId];
  // A jump can pull an ancestor into the dependency closure. Moving the shared
  // entry must not erase its old occurrence from that ancestor's page.
  if (originalEntry.parentId && closure.cardIds.has(originalEntry.parentId)) {
    const aliasId = newId('folder-occurrence');
    placements[aliasId] = { ...structuredClone(originalEntry), id: aliasId, levelId: newId('level'), pointer: folderId };
    for (const row of [...overrides]) if (sourceId(row.ZLINKED_PAGESET_ID) === folderId) overrides.push({ ...structuredClone(row), ZLINKED_PAGESET_ID: aliasId });
  }
  const pack: Board = {
    id: newId('folder-pack'), name: label, language: source.language, grid: source.grid, homeId: wrapper,
    homeIds: { [source.grid]: wrapper }, roots: { [source.grid]: wrapper }, placements, pictures, overrides,
    frozenPanels: frozenPanelItems(source).filter(item => closure.cardIds.has(item.cardId)).map(item => structuredClone(item)),
    settings: { ...starterSettings(source.grid), app_language: source.language, root_identifier: wrapper, frozen_panel: isFrozenPanelEnabled(source),
      web_folder_pack: { version: 1, folderId, dependencyCount: closure.dependencyCount } },
    phrases: [], history: [], revision: 0, createdAt: now, updatedAt: now,
    source: { kind: 'web', notice: 'Folder pack: selected folder with required linked-folder and jump dependencies. Original profile history, settings and unrelated records are excluded.' },
  };
  validateBoard(pack); return pack;
}

/** Only authoritative typed references are remapped. Selected raw evidence stays untouched. */
export function appendFolderPack(target: Board, incoming: Board, targetFolderId: string, options: { namespace?: string } = {}): FolderAppend {
  validateBoard(target); validateBoard(incoming);
  if (incoming.grid !== target.grid) throw new DataValidationError('Folder import requires the same active grid size. Switch to a matching grid before appending.');
  const parent = target.placements[targetFolderId];
  if (!parent || parent.kind !== 'folder' || parent.grid !== target.grid || parent.pointer) throw new DataValidationError('Open an original folder in the current grid before appending.');
  const entry = folderPackEntry(incoming); const closure = folderClosure(incoming, entry);
  const namespace = options.namespace ?? newId('import');
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(namespace)) throw new DataValidationError('Invalid import namespace.');
  const cardIds: Record<string, string> = Object.create(null); const pictureIds: Record<string, string> = Object.create(null); const mediaIds: Record<string, string> = Object.create(null);
  const levels = new Map<string, string>();
  let cardCount = 0; let pictureCount = 0;
  for (const id of closure.cardIds) {
    cardIds[id] = `${namespace}:card:${cardCount++}`;
    const card = incoming.placements[id];
    if (card.pictureId && !pictureIds[card.pictureId]) pictureIds[card.pictureId] = `${namespace}:picture:${pictureCount++}`;
    if (card.levelId && !levels.has(card.levelId)) levels.set(card.levelId, `${namespace}:level:${levels.size}`);
  }
  closure.mediaIds.forEach((id, index) => { mediaIds[id] = `${namespace}:media:${index}`; });
  if (Object.values(cardIds).some(id => Object.hasOwn(target.placements, id)) || Object.values(pictureIds).some(id => Object.hasOwn(target.pictures, id))) throw new DataValidationError('Import identifier collision. Retry with a new namespace.');
  const media = (value: string | undefined) => value?.startsWith('media:') && mediaIds[value.slice(6)] ? `media:${mediaIds[value.slice(6)]}` : value;
  const placements = { ...target.placements }; const pictures = { ...target.pictures };
  const columns = GRID_PRESETS[target.grid].columns;
  const next = Object.values(target.placements).filter(card => card.parentId === targetFolderId && card.grid === target.grid)
    .reduce((slot, card) => Math.max(slot, (card.row + (card.rowSpan ?? 1) - 1) * columns + card.col + (card.colSpan ?? 1)), 0);
  for (const [oldId, id] of Object.entries(cardIds)) {
    const original = incoming.placements[oldId]; const card: Card = structuredClone(original);
    card.id = id; card.parentId = original.parentId && cardIds[original.parentId] || null;
    card.levelId = original.levelId ? levels.get(original.levelId) : undefined;
    card.pictureId = original.pictureId ? pictureIds[original.pictureId] : undefined;
    card.pointer = original.pointer ? cardIds[original.pointer] : undefined;
    card.image = media(original.image); card.audio = media(original.audio);
    if (card.extra) { if (typeof card.extra.imageData === 'string') card.extra.imageData = media(card.extra.imageData)!; if (typeof card.extra.audioData === 'string') card.extra.audioData = media(card.extra.audioData)!; }
    if (card.action?.type === 'jump') card.action = { ...card.action, targetId: card.action.targetId === null ? null : cardIds[card.action.targetId], linkedPagesetId: card.action.linkedPagesetId ? cardIds[card.action.linkedPagesetId] : undefined };
    if (oldId === entry) { card.parentId = targetFolderId; card.row = Math.floor(next / columns); card.col = next % columns; card.rowSpan = 1; card.colSpan = 1; card.hidden = false; }
    placements[id] = card;
  }
  for (const [oldId, id] of Object.entries(pictureIds)) pictures[id] = { ...structuredClone(incoming.pictures[oldId]), id, image: media(incoming.pictures[oldId].image) };
  const overrides: RawRow[] = [...target.overrides ?? []];
  for (const row of incoming.overrides ?? []) {
    const id = sourceId(row.ZPAGESET_ID); const linked = sourceId(row.ZLINKED_PAGESET_ID);
    if (!id || !cardIds[id] || linked && !cardIds[linked]) continue;
    overrides.push({ ...structuredClone(row), ZPAGESET_ID: cardIds[id], ZLINKED_PAGESET_ID: linked ? cardIds[linked] : null });
  }
  const originalEntry = incoming.placements[entry];
  if (originalEntry.parentId && cardIds[originalEntry.parentId]) {
    const aliasId = `${namespace}:occurrence`;
    if (Object.hasOwn(placements, aliasId)) throw new DataValidationError('Import identifier collision.');
    placements[aliasId] = { ...structuredClone(placements[cardIds[entry]]), id: aliasId, levelId: `${namespace}:occurrence-level`,
      parentId: cardIds[originalEntry.parentId], row: originalEntry.row, col: originalEntry.col,
      rowSpan: originalEntry.rowSpan, colSpan: originalEntry.colSpan, hidden: originalEntry.hidden, pointer: cardIds[entry] };
    for (const row of [...overrides]) if (sourceId(row.ZLINKED_PAGESET_ID) === cardIds[entry]) overrides.push({ ...structuredClone(row), ZLINKED_PAGESET_ID: aliasId });
  }
  const frozenPanels = [...materializeFrozenPanels(target).frozenPanels!];
  const frozenIds = new Set(frozenPanels.map(item => item.id));
  for (const item of frozenPanelItems(incoming)) if (cardIds[item.cardId]) {
    const id = `${namespace}:frozen:${frozenPanels.length}`;
    if (frozenIds.has(id)) throw new DataValidationError('Frozen-panel import identifier collision.');
    frozenIds.add(id); frozenPanels.push({ ...structuredClone(item), id, cardId: cardIds[item.cardId] });
  }
  const board: Board = migrateFrozenPanels({ ...target, placements, pictures, overrides, frozenPanels, updatedAt: new Date().toISOString() });
  validateBoard(board);
  return { board, rootId: cardIds[entry], cardIds, pictureIds, mediaIds };
}
