import { type Board, type Phrase, type PhraseFolder, type RawRow, DataValidationError, newId } from './types.ts';
import { sourceId, validateBoard } from './model.ts';

export const PREFERRED_PHRASE_FOLDER_SETTING = 'web_phrase_folder_id';
function name(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200) throw new DataValidationError('Enter a folder name between 1 and 200 characters.');
  return trimmed;
}
function message(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 10000) throw new DataValidationError('Enter a phrase between 1 and 10,000 characters.');
  return trimmed;
}
export function importPhraseFolders(rows: RawRow[]): PhraseFolder[] {
  const ids = new Set<string>();
  return rows.map((raw, index) => {
    const id = sourceId(raw.Z_FOLDER_IDENTIFIER) ?? `source-folder-row:${sourceId(raw.Z_PK) ?? index}`;
    if (ids.has(id)) throw new DataValidationError('Duplicate quick-access folder identifier.');
    ids.add(id);
    return { id, name: typeof raw.Z_FOLDER_NAME === 'string' ? raw.Z_FOLDER_NAME : '', isDefault: raw.Z_IS_DEFAULT === 1, raw };
  });
}
function legacyNameId(value: string): string {
  let hash = 2166136261;
  for (const character of value) { hash ^= character.codePointAt(0)!; hash = Math.imul(hash, 16777619); }
  return `legacy-phrase-folder:${(hash >>> 0).toString(16)}`;
}

/** Upgrade only the normalized view; source tables and their unknown fields are never edited. */
export function phraseLibrary(board: Board): { folders: PhraseFolder[]; phrases: Phrase[] } {
  const folders = board.phraseFolders ? [...board.phraseFolders] : importPhraseFolders(board.raw?.tables.ZQUICKACCESSFOLDERS ?? []);
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const phrases = board.phrases.map(phrase => {
    let folder = phrase.folderId ? byId.get(phrase.folderId) : undefined;
    if (!folder && phrase.folderId) {
      folder = { id: phrase.folderId, name: phrase.folderName ?? `Folder ${phrase.folderId}` };
      folders.push(folder); byId.set(folder.id, folder);
    } else if (!folder && phrase.folderName) {
      const candidates = folders.filter(item => item.name === phrase.folderName);
      if (candidates.length === 1) folder = candidates[0];
      else {
        const baseId = legacyNameId(phrase.folderName); let id = baseId; let suffix = 1;
        while (byId.has(id) && byId.get(id)!.name !== phrase.folderName) id = `${baseId}:${suffix++}`;
        folder = byId.get(id);
        if (!folder) { folder = { id, name: phrase.folderName }; folders.push(folder); byId.set(id, folder); }
      }
    }
    return folder && (phrase.folderId !== folder.id || phrase.folderName !== folder.name) ? { ...phrase, folderId: folder.id, folderName: folder.name } : phrase;
  });
  return { folders, phrases };
}
export function materializePhraseFolders(board: Board): Board {
  const library = phraseLibrary(board); return { ...board, phraseFolders: library.folders, phrases: library.phrases };
}
function finish(board: Board): Board { validateBoard(board); return board; }
function folderById(board: Board, id: string): PhraseFolder {
  const found = board.phraseFolders?.find(folder => folder.id === id);
  if (!found) throw new DataValidationError('This phrase folder is unavailable.');
  return found;
}
function uniqueName(board: Board, value: string, exceptId?: string): string {
  const label = name(value);
  if (board.phraseFolders?.some(folder => folder.id !== exceptId && folder.name.trim().toLocaleLowerCase() === label.toLocaleLowerCase())) throw new DataValidationError('A phrase folder already has that name.');
  return label;
}
export function preferredPhraseFolderId(board: Board): string | undefined {
  const preferred = board.settings[PREFERRED_PHRASE_FOLDER_SETTING];
  return typeof preferred === 'string' && phraseLibrary(board).folders.some(folder => folder.id === preferred) ? preferred : undefined;
}
export function setPreferredPhraseFolder(board: Board, folderId: string | null): Board {
  const next = materializePhraseFolders(board); const settings = { ...next.settings };
  if (folderId === null) delete settings[PREFERRED_PHRASE_FOLDER_SETTING];
  else { folderById(next, folderId); settings[PREFERRED_PHRASE_FOLDER_SETTING] = folderId; }
  return finish({ ...next, settings });
}
export function createPhraseFolder(board: Board, value: string, options: { id?: string } = {}): Board {
  const next = materializePhraseFolders(board); const label = uniqueName(next, value); const id = options.id ?? newId('phrase-folder');
  if (next.phraseFolders!.some(folder => folder.id === id)) throw new DataValidationError('Phrase-folder identifier collision.');
  return finish({ ...next, phraseFolders: [...next.phraseFolders!, { id, name: label, isDefault: false }] });
}
export function renamePhraseFolder(board: Board, folderId: string, value: string): Board {
  const next = materializePhraseFolders(board); folderById(next, folderId); const label = uniqueName(next, value, folderId);
  return finish({ ...next, phraseFolders: next.phraseFolders!.map(folder => folder.id === folderId ? { ...folder, name: label } : folder),
    phrases: next.phrases.map(phrase => phrase.folderId === folderId ? { ...phrase, folderName: label } : phrase) });
}
function selected(board: Board, ids: readonly string[]): Set<string> {
  const unique = new Set(ids); const existing = new Set(board.phrases.map(phrase => phrase.id));
  if (!unique.size || unique.size !== ids.length || ids.some(id => !existing.has(id))) throw new DataValidationError('Select existing phrases once each.');
  return unique;
}
function placed(phrase: Phrase, folder?: PhraseFolder): Phrase {
  const next = { ...phrase }; delete next.folderId; delete next.folderName;
  return folder ? { ...next, folderId: folder.id, folderName: folder.name } : next;
}
export function addPhrase(board: Board, text: string, options: { folderId?: string | null; newFolderName?: string } = {}): Board {
  if (options.newFolderName !== undefined && options.folderId !== undefined) throw new DataValidationError('Choose either an existing folder or a new folder.');
  let next = materializePhraseFolders(board); let folderId = options.folderId;
  if (options.newFolderName !== undefined) { next = createPhraseFolder(next, options.newFolderName); folderId = next.phraseFolders!.at(-1)!.id; }
  else if (folderId === undefined) folderId = preferredPhraseFolderId(next);
  const folder = folderId ? folderById(next, folderId) : undefined;
  return finish({ ...next, phrases: [...next.phrases, placed({ id: newId('phrase'), text: message(text), isDefault: false }, folder)] });
}
export function updatePhrase(board: Board, id: string, changes: { text?: string; folderId?: string | null }): Board {
  const next = materializePhraseFolders(board); selected(next, [id]);
  const destination = changes.folderId ? folderById(next, changes.folderId) : undefined;
  return finish({ ...next, phrases: next.phrases.map(phrase => {
    if (phrase.id !== id) return phrase;
    let updated = changes.folderId === undefined ? phrase : placed(phrase, destination);
    if (changes.text !== undefined) updated = { ...updated, text: message(changes.text) };
    return updated;
  }) });
}
export function movePhrases(board: Board, ids: readonly string[], folderId: string | null, options: { copy?: boolean } = {}): Board {
  const next = materializePhraseFolders(board); const chosen = selected(next, ids); const folder = folderId ? folderById(next, folderId) : undefined;
  if (options.copy) return finish({ ...next, phrases: [...next.phrases, ...next.phrases.filter(phrase => chosen.has(phrase.id)).map(phrase => placed({ ...phrase, id: newId('phrase'), isDefault: false }, folder))] });
  return finish({ ...next, phrases: next.phrases.map(phrase => chosen.has(phrase.id) ? placed(phrase, folder) : phrase) });
}
export function deletePhrases(board: Board, ids: readonly string[]): Board {
  const next = materializePhraseFolders(board); const chosen = selected(next, ids);
  return finish({ ...next, phrases: next.phrases.filter(phrase => !chosen.has(phrase.id)) });
}
export function duplicatePhraseFolder(board: Board, folderId: string, newName: string): Board {
  const original = materializePhraseFolders(board); const source = folderById(original, folderId);
  const next = createPhraseFolder(original, newName); const destination = next.phraseFolders!.at(-1)!;
  const copied = source.raw ? { ...destination, raw: structuredClone(source.raw) } : destination;
  const result = { ...next, phraseFolders: next.phraseFolders!.map(folder => folder.id === destination.id ? copied : folder) };
  const ids = original.phrases.filter(phrase => phrase.folderId === folderId).map(phrase => phrase.id);
  return ids.length ? movePhrases(result, ids, destination.id, { copy: true }) : finish(result);
}
export function deletePhraseFolder(board: Board, folderId: string, options: { strategy?: 'unfiled' | 'delete' | 'move'; destinationId?: string } = {}): Board {
  let next = materializePhraseFolders(board); folderById(next, folderId);
  const ids = next.phrases.filter(phrase => phrase.folderId === folderId).map(phrase => phrase.id); const strategy = options.strategy ?? 'unfiled';
  if (!['unfiled', 'delete', 'move'].includes(strategy)) throw new DataValidationError('Choose how to handle phrases in this folder.');
  if (strategy === 'move' && (!options.destinationId || options.destinationId === folderId)) throw new DataValidationError('Choose a different destination folder.');
  if (strategy === 'move') folderById(next, options.destinationId!);
  if (ids.length) next = strategy === 'delete' ? deletePhrases(next, ids) : movePhrases(next, ids, strategy === 'move' ? options.destinationId! : null);
  const settings = { ...next.settings };
  if (settings[PREFERRED_PHRASE_FOLDER_SETTING] === folderId) delete settings[PREFERRED_PHRASE_FOLDER_SETTING];
  return finish({ ...next, settings, phraseFolders: next.phraseFolders!.filter(folder => folder.id !== folderId) });
}
