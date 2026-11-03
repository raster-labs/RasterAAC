import { useEffect, useMemo, useRef, useState } from 'react';
import { type Board, addPhrase, createPhraseFolder, deletePhraseFolder, deletePhrases, duplicatePhraseFolder, movePhrases, phraseLibrary, preferredPhraseFolderId, renamePhraseFolder, setPreferredPhraseFolder, updatePhrase } from '@avaz/domain';
import { Field } from './common';

interface Props { board: Board; onSave: (board: Board) => Promise<void>; onNotice: (message: string) => void; onUseText?: (text: string) => void }
const ALL = 'all', UNFILED = 'unfiled', NEW = 'new';
const option = (id: string) => `folder:${id}`;
const folderId = (value: string) => value.startsWith('folder:') ? value.slice(7) : null;

/** Personal quick-access authoring. Source tables remain an immutable import archive. */
export function PhraseLibrary({ board, onSave, onNotice, onUseText }: Props) {
  const library = useMemo(() => phraseLibrary(board), [board]);
  const preferred = preferredPhraseFolderId(board);
  const [filter, setFilter] = useState(ALL), [query, setQuery] = useState('');
  const [text, setText] = useState(''), [target, setTarget] = useState(preferred ? option(preferred) : UNFILED), [newFolder, setNewFolder] = useState('');
  const [folderName, setFolderName] = useState(''), [renamed, setRenamed] = useState(''), [duplicateName, setDuplicateName] = useState('');
  const [deletion, setDeletion] = useState<'unfiled' | 'move' | 'delete'>('unfiled'), [deleteTarget, setDeleteTarget] = useState('');
  const [chosen, setChosen] = useState<string[]>([]), [moveTarget, setMoveTarget] = useState(UNFILED);
  const [editing, setEditing] = useState<{ id: string; text: string; target: string }>();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [undo, setUndo] = useState<{ before: Board; revision: number }>();
  const lock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const selectedFolder = library.folders.find(folder => option(folder.id) === filter);
  useEffect(() => { setRenamed(selectedFolder?.name ?? ''); setDuplicateName(selectedFolder ? `${selectedFolder.name} copy` : ''); setDeletion('unfiled'); setDeleteTarget(''); }, [selectedFolder?.id, selectedFolder?.name]);
  useEffect(() => {
    const exists = (value: string) => !value.startsWith('folder:') || library.folders.some(folder => option(folder.id) === value);
    if (!exists(filter)) setFilter(ALL); if (!exists(target)) setTarget(UNFILED); if (!exists(moveTarget)) setMoveTarget(UNFILED);
    setChosen(ids => ids.filter(id => library.phrases.some(phrase => phrase.id === id)));
    if (editing && !library.phrases.some(phrase => phrase.id === editing.id)) setEditing(undefined);
  }, [board.revision, library]);
  const visible = library.phrases.filter(phrase => (filter === ALL || filter === UNFILED && !phrase.folderId || phrase.folderId === folderId(filter)) && phrase.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const counts = new Map<string, number>(); for (const phrase of library.phrases) if (phrase.folderId) counts.set(phrase.folderId, (counts.get(phrase.folderId) ?? 0) + 1);
  const options = <><option value={UNFILED}>Unfiled</option>{library.folders.map(folder => <option key={folder.id} value={option(folder.id)}>{folder.name || '(Unnamed folder)'}</option>)}</>;
  const commit = async (change: (current: Board) => Board, notice: string, after?: () => void) => {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try {
      const next = change(board); await onSave(next);
      if (mounted.current) { setUndo({ before: board, revision: board.revision + 1 }); after?.(); onNotice(notice); }
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : 'The phrase change could not be saved.'); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  return <section aria-label="Personal phrases">
    <p>Organize saved sentences in personal folders for quick access. Changes stay in this profile.</p>
    {error && <p role="alert" className="notice error">{error}</p>}
    <fieldset disabled={busy}>
      <legend>Save a phrase</legend>
      <Field label="New phrase"><textarea value={text} maxLength={10000} onChange={event => setText(event.target.value)} rows={3}/></Field>
      <Field label="Save phrase in"><select value={target} onChange={event => setTarget(event.target.value)}>{options}<option value={NEW}>Create a new folder…</option></select></Field>
      {target === NEW && <Field label="New phrase folder name"><input value={newFolder} maxLength={200} onChange={event => setNewFolder(event.target.value)}/></Field>}
      <button className="primary" disabled={!text.trim() || target === NEW && !newFolder.trim()} onClick={() => void commit(current => addPhrase(current, text, target === NEW ? { newFolderName: newFolder } : { folderId: folderId(target) }), 'Phrase saved.', () => { setText(''); setNewFolder(''); if (target === NEW) setTarget(UNFILED); })}>Save phrase</button>
    </fieldset>
    <details><summary>Manage phrase folders</summary><fieldset disabled={busy}>
      <Field label="Create empty phrase folder"><input value={folderName} maxLength={200} onChange={event => setFolderName(event.target.value)}/></Field>
      <button disabled={!folderName.trim()} onClick={() => void commit(current => createPhraseFolder(current, folderName), 'Empty phrase folder created.', () => setFolderName(''))}>Create folder</button>
      <Field label="Preferred save folder" hint="Used when saving the current sentence. Source default flags are retained separately."><select value={preferred ? option(preferred) : UNFILED} onChange={event => { const id = folderId(event.target.value); void commit(current => setPreferredPhraseFolder(current, id), 'Preferred save folder updated.', () => setTarget(id ? option(id) : UNFILED)); }}>{options}</select></Field>
      <p>Select a folder below to rename, duplicate, or remove it. History is separate from personal phrase folders. Removing imported phrases changes the active library; complete backups still retain the original imported records.</p>
    </fieldset></details>
    <Field label="Phrase folder"><select disabled={busy} value={filter} onChange={event => { setFilter(event.target.value); setChosen([]); }}>
      <option value={ALL}>All phrases ({library.phrases.length})</option><option value={UNFILED}>Unfiled ({library.phrases.filter(phrase => !phrase.folderId).length})</option>
      {library.folders.map(folder => <option key={folder.id} value={option(folder.id)}>{folder.name || '(Unnamed folder)'} ({counts.get(folder.id) ?? 0})</option>)}
    </select></Field>
    {selectedFolder && <details><summary>Edit this folder: {selectedFolder.name || '(Unnamed folder)'}</summary><fieldset disabled={busy}>
      {selectedFolder.isDefault && <p>Imported source default flag: on. This does not select the web app’s preferred save folder.</p>}
      <Field label="Rename phrase folder"><input value={renamed} maxLength={200} onChange={event => setRenamed(event.target.value)}/></Field>
      <button disabled={!renamed.trim() || renamed === selectedFolder.name} onClick={() => void commit(current => renamePhraseFolder(current, selectedFolder.id, renamed), 'Phrase folder renamed.')}>Rename folder</button>
      <Field label="Duplicate folder name"><input value={duplicateName} maxLength={200} onChange={event => setDuplicateName(event.target.value)}/></Field>
      <button disabled={!duplicateName.trim()} onClick={() => void commit(current => duplicatePhraseFolder(current, selectedFolder.id, duplicateName), 'Folder and phrases duplicated.')}>Duplicate folder and phrases</button>
      <Field label="When deleting this folder"><select value={deletion} onChange={event => setDeletion(event.target.value as typeof deletion)}><option value="unfiled">Keep its phrases in Unfiled</option><option value="move">Move its phrases to another folder</option><option value="delete">Delete the folder and its phrases</option></select></Field>
      {deletion === 'move' && <Field label="Destination for deleted folder phrases"><select value={deleteTarget} onChange={event => setDeleteTarget(event.target.value)}><option value="">Choose another folder</option>{library.folders.filter(folder => folder.id !== selectedFolder.id).map(folder => <option key={folder.id} value={folder.id}>{folder.name || '(Unnamed folder)'}</option>)}</select></Field>}
      <button className="danger" disabled={deletion === 'move' && !deleteTarget} onClick={() => { if (confirm(deletion === 'delete' ? 'Delete this folder and all of its saved phrases?' : 'Remove this folder and keep its phrases in the selected destination?')) void commit(current => deletePhraseFolder(current, selectedFolder.id, { strategy: deletion, destinationId: deleteTarget || undefined }), 'Phrase folder removed.', () => setFilter(ALL)); }}>Delete folder</button>
    </fieldset></details>}
    <Field label="Find a phrase"><input value={query} onChange={event => setQuery(event.target.value)} type="search"/></Field>
    {!!visible.length && <button disabled={busy} onClick={() => setChosen(visible.map(phrase => phrase.id))}>Select visible phrases</button>}
    {!!chosen.length && <fieldset disabled={busy}><legend>{chosen.length} selected phrases</legend>
      <Field label="Selected phrase destination"><select value={moveTarget} onChange={event => setMoveTarget(event.target.value)}>{options}</select></Field>
      <div className="button-row"><button onClick={() => void commit(current => movePhrases(current, chosen, folderId(moveTarget)), 'Selected phrases moved.', () => setChosen([]))}>Move selected</button>
        <button onClick={() => void commit(current => movePhrases(current, chosen, folderId(moveTarget), { copy: true }), 'Selected phrases copied.', () => setChosen([]))}>Copy selected</button>
        <button className="danger" onClick={() => { if (confirm(`Delete ${chosen.length} saved phrases?`)) void commit(current => deletePhrases(current, chosen), 'Selected phrases deleted.', () => setChosen([])); }}>Delete selected</button>
        <button onClick={() => setChosen([])}>Clear selection</button></div>
    </fieldset>}
    <ul className="library-list">{visible.map(phrase => <li key={phrase.id}>
      <div><label><input type="checkbox" disabled={busy} checked={chosen.includes(phrase.id)} aria-label={`Select phrase: ${phrase.text}`} onChange={event => setChosen(ids => event.target.checked ? [...ids, phrase.id] : ids.filter(id => id !== phrase.id))}/><strong>{phrase.text}</strong></label><small>{phrase.folderName || 'Unfiled'}</small></div>
      {editing?.id === phrase.id ? <fieldset disabled={busy}><legend>Edit saved phrase</legend>
        <Field label="Saved phrase text"><textarea value={editing.text} maxLength={10000} onChange={event => setEditing({ ...editing, text: event.target.value })}/></Field>
        <Field label="Saved phrase folder"><select value={editing.target} onChange={event => setEditing({ ...editing, target: event.target.value })}>{options}</select></Field>
        <button disabled={!editing.text.trim()} onClick={() => void commit(current => updatePhrase(current, phrase.id, { text: editing.text, folderId: folderId(editing.target) }), 'Phrase updated.', () => setEditing(undefined))}>Save phrase changes</button><button onClick={() => setEditing(undefined)}>Cancel phrase edit</button>
      </fieldset> : <div className="button-row">
        {onUseText && <button onClick={() => onUseText(phrase.text)}>Use phrase</button>}
        <button onClick={() => void navigator.clipboard.writeText(phrase.text).then(() => onNotice('Text copied.')).catch(() => setError('The browser could not copy this phrase.'))}>Copy text</button>
        <button disabled={busy} onClick={() => setEditing({ id: phrase.id, text: phrase.text, target: phrase.folderId ? option(phrase.folderId) : UNFILED })}>Edit phrase</button>
        <button className="danger" disabled={busy} onClick={() => { if (confirm('Delete this saved phrase?')) void commit(current => deletePhrases(current, [phrase.id]), 'Phrase deleted.'); }}>Delete</button>
      </div>}
    </li>)}</ul>
    {!visible.length && <p>{query ? 'No phrases match this search.' : selectedFolder ? 'This phrase folder is empty.' : 'No saved phrases in this view.'}</p>}
    {undo && <div className="button-row"><button disabled={busy || board.revision !== undo.revision} onClick={() => void commit(() => ({ ...undo.before, revision: board.revision }), 'Phrase change undone.', () => setUndo(undefined))}>Undo last phrase change</button>{board.revision !== undo.revision && <small>Undo is unavailable after another profile change.</small>}</div>}
    {busy && <p role="status">Saving phrase changes…</p>}
  </section>;
}
