import { useEffect, useMemo, useRef, useState } from 'react';
import { type Board, type ProfileSummary, type WebBackup, type Progress, createStarterProfile, newId, parseSettings, applyImportedSettings, folderClosure, folderPackEntry } from '@avaz/domain';
import { repository, importSQLite, parseBackup, type MediaRecord } from '../data';
import { Field, download } from './common';
import { PhraseLibrary } from './PhraseLibrary';
import { AvrtImport } from './AvrtImport';
import { RecoverySnapshots } from './RecoverySnapshots';
import { planResources, prepareResources } from '../data/resource-import';

type Tab = 'phrases' | 'history' | 'profiles' | 'import' | 'storage';
const tabs: [Tab, string][] = [['phrases', 'Phrases'], ['history', 'History'], ['profiles', 'Profiles'], ['import', 'Import & backup'], ['storage', 'Storage']];
const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
export interface LibraryProps {
  board: Board;
  onSave: (board: Board) => Promise<void>;
  onOpenProfile: (board: Board) => Promise<void>;
  onNotice: (message: string) => void;
  initialTab?: string;
  onUseText?: (text: string) => void;
  currentFolderId?: string;
  currentLinkedContext?: string;
  /** Refresh an already committed same-profile revision without saving it again. */
  onCommitted?: (board: Board) => void | Promise<void>;
}
export function Library({ board, onSave, onOpenProfile, onNotice, initialTab = 'phrases', onUseText, currentFolderId, currentLinkedContext, onCommitted }: LibraryProps) {
  const initial = initialTab === 'backup' ? 'import' : initialTab;
  const [tab, setTab] = useState<Tab>(tabs.some(([id]) => id === initial) ? initial as Tab : 'phrases');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [profileName, setProfileName] = useState(''); const [rename, setRename] = useState(board.name);
  const [sqlite, setSqlite] = useState<File>(); const [settingsFile, setSettingsFile] = useState<File>();
  const [nativeFile, setNativeFile] = useState<File>();
  const [preview, setPreview] = useState<{ board: Board; backup?: WebBackup }>();
  const [progress, setProgress] = useState<Progress>();
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [lastAppend, setLastAppend] = useState<{ before: Board; revision: number }>();
  const [resourceFiles, setResourceFiles] = useState<File[]>([]);
  const [stripResourceRoot, setStripResourceRoot] = useState(false);
  const [selectedResources, setSelectedResources] = useState<string[]>([]);
  const resourcePreview = useMemo(() => {
    try { return { plan: planResources(board, resourceFiles, { stripRootFolder: stripResourceRoot }), error: '' }; }
    catch (reason) { return { plan: undefined, error: reason instanceof Error ? reason.message : 'Resource preview failed.' }; }
  }, [board.id, board.revision, board.placements, resourceFiles, stripResourceRoot]);
  useEffect(() => { setSelectedResources(resourcePreview.plan?.matches.map(match => match.path) ?? []); }, [resourcePreview]);
  const destination = currentFolderId ?? board.homeId;
  const exportFolderId = currentLinkedContext ?? destination;
  const folderSummary = useMemo(() => {
    try { return { closure: folderClosure(board, exportFolderId), error: '' }; }
    catch (reason) { return { closure: undefined, error: reason instanceof Error ? reason.message : 'This folder cannot be exported.' }; }
  }, [board.placements, board.overrides, board.grid, exportFolderId]);
  const appendSummary = useMemo(() => {
    if (!preview?.backup) return undefined;
    try { const id = folderPackEntry(preview.board); return { closure: folderClosure(preview.board, id), label: preview.board.placements[id]?.label, error: '' }; }
    catch (reason) { return { closure: undefined, label: '', error: reason instanceof Error ? reason.message : 'Invalid folder references.' }; }
  }, [preview]);
  const controller = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(true);
  const refresh = async () => {
    const [list, entries] = await Promise.all([repository.listProfiles(), repository.listMedia(board.id)]);
    if (mounted.current) { setProfiles(list); setMedia(entries); }
    if (navigator.storage) {
      const estimate = await navigator.storage.estimate(); const persisted = await navigator.storage.persisted?.();
      if (mounted.current) setStorage({ ...estimate, persisted });
    }
  };
  useEffect(() => { mounted.current = true; void refresh().catch(err => setError(err.message)); return () => { mounted.current = false; controller.current?.abort(); }; }, [board.id, board.revision]);
  useEffect(() => { setRename(board.name); }, [board.name]);
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await job(); } catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : 'The operation could not be completed.'); }
    finally { if (mounted.current) setBusy(false); }
  };
  const settings = async () => { if (!settingsFile) return {}; if (settingsFile.size > 2 * 1024 * 1024) throw new Error('Settings exceed 2 MiB.'); return parseSettings(await settingsFile.text()); };
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); onNotice('Text copied.'); };
  const exportCurrent = async () => {
    const backup = await repository.exportProfile(board.id);
    const filename = `pixie-${board.name.replace(/[^a-z0-9-]/gi, '-').slice(0, 60) || 'communication'}-${new Date().toISOString().slice(0, 10)}.aac.json`;
    download(new Blob([backup], { type: 'application/json' }), filename); onNotice('Backup downloaded. Keep it somewhere safe.');
  };
  const resourcePanel = <details><summary>Supply missing pictures and audio files</summary>
    <p>Select files you have available locally. Matching uses the exact relative path, including subfolders and letter case. Files with the same basename in different folders are never substituted for each other.</p>
    <p>Up to 500 files and 128 MiB per batch; 32 MiB per file. Local files larger than 8 MiB cannot be uploaded through the cloud media API. Supported formats: PNG, JPEG, GIF, WebP, MP3, WAV, Ogg, M4A/MP4 and WebM. Codec playback depends on the browser.</p>
    <Field label="Resource folder"><input type="file" multiple disabled={busy} ref={element => { element?.setAttribute('webkitdirectory', ''); }} onChange={event => { setResourceFiles(Array.from(event.target.files ?? [])); setStripResourceRoot(false); event.target.value = ''; }}/></Field>
    <Field label="Resource files (direct relative filenames)"><input type="file" multiple disabled={busy} onChange={event => { setResourceFiles(Array.from(event.target.files ?? [])); setStripResourceRoot(false); event.target.value = ''; }}/></Field>
    {!!resourceFiles.length && <>
      <label className="toggle-row"><span>Remove the selected containing folder from file paths{resourcePreview.plan?.root && <small>Removes only “{resourcePreview.plan.root}/”. Source card paths are not shortened.</small>}</span><input type="checkbox" disabled={busy} checked={stripResourceRoot} onChange={event => setStripResourceRoot(event.target.checked)}/></label>
      {resourcePreview.error && <p role="alert" className="notice">{resourcePreview.error}</p>}
      {resourcePreview.plan && <>
        <p role="status">{resourcePreview.plan.matches.length} matched paths · {resourcePreview.plan.unmatchedFiles.length} unmatched files · {resourcePreview.plan.ambiguousPaths.length} ambiguous paths · {resourcePreview.plan.unsupported.length} unsupported files · {resourcePreview.plan.unmatchedReferences.length} unresolved source paths.</p>
        <p>Review the selected bindings below. A checked file will replace every listed card field using that exact source path, including other grid presets. Original source fields stay preserved in the card’s raw data.</p>
        <ul className="library-list">{resourcePreview.plan.matches.map(match => <li key={match.path}>
          <label><input type="checkbox" disabled={busy} checked={selectedResources.includes(match.path)} onChange={event => setSelectedResources(paths => event.target.checked ? [...paths, match.path] : paths.filter(path => path !== match.path))}/><code>{match.path}</code> · {match.bindings.length} card bindings</label>
          <details><summary>Preview card bindings</summary><ul>{match.bindings.slice(0, 50).map(binding => <li key={`${binding.cardId}-${binding.field}`}>{board.placements[binding.cardId]?.label} · {board.placements[binding.cardId]?.grid} pictures · {binding.field} · {binding.cardId}</li>)}</ul>{match.bindings.length > 50 && <p>First 50 of {match.bindings.length} bindings shown. All use the exact path above.</p>}</details>
        </li>)}</ul>
        {!!resourcePreview.plan.unmatchedFiles.length && <details><summary>Unmatched files ({resourcePreview.plan.unmatchedFiles.length})</summary><ul>{resourcePreview.plan.unmatchedFiles.map(path => <li key={path}><code>{path}</code></li>)}</ul></details>}
        {!!resourcePreview.plan.ambiguousPaths.length && <details><summary>Ambiguous paths — skipped ({resourcePreview.plan.ambiguousPaths.length})</summary><ul>{resourcePreview.plan.ambiguousPaths.map(path => <li key={path}><code>{path}</code></li>)}</ul><p>Remove duplicate normalized paths and select the files again.</p></details>}
        {!!resourcePreview.plan.unsupported.length && <details><summary>Unsupported files — skipped ({resourcePreview.plan.unsupported.length})</summary><ul>{resourcePreview.plan.unsupported.map((item, index) => <li key={index}><code>{item.path}</code>: {item.reason}</li>)}</ul></details>}
        {!!resourcePreview.plan.unmatchedReferences.length && <details><summary>Unresolved source paths ({resourcePreview.plan.unmatchedReferences.length})</summary><ul>{resourcePreview.plan.unmatchedReferences.slice(0, 100).map(path => <li key={path}><code>{path}</code></li>)}</ul>{resourcePreview.plan.unmatchedReferences.length > 100 && <p>Showing the first 100 paths.</p>}</details>}
        <button className="primary" disabled={busy || !selectedResources.length} onClick={() => void run(async () => {
          controller.current = new AbortController(); const signal = controller.current.signal;
          try {
            const batch = await prepareResources(board, resourceFiles, resourcePreview.plan!, selectedResources, { signal, onProgress: setProgress });
            const saved = await repository.attachResourceBatch(board, batch, signal);
            if (onCommitted) await onCommitted(saved); else await onOpenProfile(saved);
            setResourceFiles([]); setStripResourceRoot(false); onNotice(`Attached ${batch.media.length} resource files to ${batch.bindings.length} card fields.`); await refresh();
          } finally { controller.current = undefined; setProgress(undefined); }
        })}>Validate and attach selected resources</button>
      </>}
      <button disabled={busy} onClick={() => { setResourceFiles([]); setStripResourceRoot(false); }}>Clear resource selection</button>
    </>}
  </details>;
  return <section aria-label="Communication library">
    <div className="tabs" role="tablist" aria-label="Library sections">{tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} aria-controls={`library-${id}`} id={`tab-${id}`} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div role="tabpanel" id={`library-${tab}`} aria-labelledby={`tab-${tab}`}>
      {tab === 'phrases' && <PhraseLibrary key={board.id} board={board} onSave={onSave} onNotice={onNotice} onUseText={onUseText}/>}
      {tab === 'history' && <>
        <p>Communication history stays in this profile on this browser.</p>
        <button className="danger" disabled={busy || !board.history?.length} onClick={() => { if (confirm('Clear this profile’s communication history?')) void run(() => onSave({ ...board, history: [] })); }}>Clear history</button>
        <ul className="library-list">{[...(board.history ?? [])].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(item => <li key={item.id}><div><strong>{item.text}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></div><div className="button-row">{onUseText && <button onClick={() => onUseText(item.text)}>Use again</button>}<button onClick={() => void run(() => copy(item.text))}>Copy text</button></div></li>)}</ul>
        {!board.history?.length && <p>No communication history has been saved.</p>}
      </>}
      {tab === 'profiles' && <>
        <p>Each local profile has its own vocabulary, phrases, settings and media. Local profiles do not require an online account.</p>
        <Field label="Current profile name"><input value={rename} maxLength={200} onChange={event => setRename(event.target.value)}/></Field>
        <button disabled={busy || !rename.trim() || rename.trim() === board.name} onClick={() => void run(() => onSave({ ...board, name: rename.trim() }))}>Rename profile</button>
        <Field label="New profile name"><input value={profileName} maxLength={200} onChange={event => setProfileName(event.target.value)} placeholder="My communication"/></Field>
        <button className="primary" disabled={busy} onClick={() => void run(async () => { const saved = await repository.saveProfile(createStarterProfile(profileName.trim() || 'My communication')); setProfileName(''); await onOpenProfile(saved); await refresh(); })}>Create with starter pack</button>
        <ul className="library-list">{profiles.map(profile => <li key={profile.id}><div><strong>{profile.name}{profile.id === board.id ? ' · Current' : ''}</strong><small>{profile.grid} pictures · {profile.language} · revision {profile.revision}</small></div><div className="button-row">
          <button disabled={busy || profile.id === board.id} onClick={() => void run(async () => { const selected = await repository.loadProfile(profile.id); if (!selected) throw new Error('This profile was removed in another window.'); await onOpenProfile(selected); })}>Open</button>
          <button className="danger" disabled={busy} onClick={() => { if (!confirm(`Delete “${profile.name}” and all its local media? Download a backup first if you need to keep it.`)) return; void run(async () => {
            let replacement: Board | undefined;
            if (profile.id === board.id) {
              const alternative = profiles.find(row => row.id !== profile.id); replacement = alternative ? await repository.loadProfile(alternative.id) : undefined;
              if (!replacement) replacement = await repository.saveProfile(createStarterProfile());
            }
            await repository.deleteProfile(profile.id, profile.revision); if (replacement) await onOpenProfile(replacement); await refresh();
          }); }}>Delete</button>
        </div></li>)}</ul>
      </>}
      {tab === 'import' && <>
        {resourcePanel}
        <h3>Back up this profile</h3><p>Downloads vocabulary, raw imported data, settings, phrases, history and locally stored media. Keep personal backups private.</p>
        <button className="primary" disabled={busy} onClick={() => void run(exportCurrent)}>Download complete backup</button>
        <RecoverySnapshots key={board.id} board={board} busy={busy} run={run} onOpenProfile={onOpenProfile} onNotice={onNotice}/>
        <h3>Share the current folder</h3>
        <p><strong>{board.placements[exportFolderId]?.label || 'Current folder'}</strong>{folderSummary.closure && <> · {folderSummary.closure.cardIds.size.toLocaleString()} placements, including {folderSummary.closure.dependencyCount.toLocaleString()} additional linked-folder or jump dependencies.</>}</p>
        <p>The folder pack includes required linked content and its local pictures and recordings. Unrelated vocabulary, history, phrases, account metadata and profile settings are excluded. Links can include content outside this folder.</p>
        {folderSummary.error && <p className="notice">{folderSummary.error}</p>}
        <button disabled={busy || !folderSummary.closure} onClick={() => void run(async () => {
          const backup = await repository.exportFolder(board.id, exportFolderId);
          const name = (board.placements[exportFolderId]?.label || 'folder').replace(/[^a-z0-9-]/gi, '-').slice(0, 60);
          download(new Blob([backup], { type: 'application/json' }), `pixie-${name}.folder.aac.json`); onNotice('Folder pack downloaded with required linked dependencies.');
        })}>Download folder and dependencies</button>
        <h3>Open a web backup</h3><Field label="AAC backup (.aac.json)"><input type="file" accept=".json,.aac.json,application/json" onChange={event => { setNativeFile(event.target.files?.[0]); setPreview(undefined); }}/></Field>
        <button disabled={busy || !nativeFile} onClick={() => void run(async () => { const backup = await parseBackup(nativeFile!); setPreview({ board: backup.profile, backup }); })}>Check backup</button>
        <AvrtImport disabled={busy} onBusyChange={setBusy} onPreview={backup => setPreview({ board: backup.profile, backup })}/>
        <h3>Import a decoded Android AAC database</h3><p>Choose a decoded SQLite database and, optionally, its settings JSON. Files are processed locally. Proprietary symbol and audio files are not included in a database alone.</p>
        <Field label="SQLite vocabulary"><input type="file" accept=".sqlite,.db,.sqlite3" onChange={event => { setSqlite(event.target.files?.[0]); setPreview(undefined); }}/></Field>
        <Field label="Optional Android AAC settings (.json)"><input type="file" accept=".json,application/json" onChange={event => { setSettingsFile(event.target.files?.[0]); setPreview(undefined); }}/></Field>
        <div className="button-row"><button disabled={busy || !sqlite} onClick={() => void run(async () => {
          controller.current = new AbortController(); setPreview(undefined);
          try { const imported = await importSQLite(sqlite!, await settings(), setProgress, { signal: controller.current.signal }); setPreview({ board: imported }); } finally { controller.current = undefined; setProgress(undefined); }
        })}>Inspect database</button>
        <button disabled={busy || !settingsFile} onClick={() => void run(async () => { const next = applyImportedSettings(board, await settings()); await onSave(next); onNotice('Settings imported into this profile.'); })}>Apply settings to current profile</button>
        {busy && controller.current && <button onClick={() => controller.current?.abort()}>Cancel import</button>}</div>
        {progress && <p role="status">{progress.message ?? progress.phase} ({progress.completed}/{progress.total})</p>}
        {preview && <div className="import-preview"><h3>Ready to import: {preview.board.name}</h3><p>{Object.keys(preview.board.placements).length.toLocaleString()} placements · {Object.keys(preview.board.pictures).length.toLocaleString()} picture records · {Object.keys(preview.board.homeIds).length} grid presets · {preview.backup?.media.length ?? 0} included media files</p>
          <p>Import as a new profile, or append the backup’s entry folder to the current folder.</p>
          {preview.board.diagnostics?.map((item, index) => <p key={`${item.code}-${index}`}>{item.message}{item.count ? ` (${item.count})` : ''}</p>)}
          <button className="primary" disabled={busy} onClick={() => void run(async () => {
            const saved = preview.backup ? await repository.restoreBackup(preview.backup, { asNew: true }) : await repository.saveProfile({ ...preview.board, id: newId('profile'), revision: 0 });
            setPreview(undefined); await onOpenProfile(saved); onNotice('Imported as a new profile.'); await refresh();
          })}>Import as new profile</button>
          {appendSummary && <><h3>Append “{appendSummary.label || 'entry folder'}”</h3>
            <p>Adds a new folder inside “{board.placements[destination]?.label}” in the {preview.board.grid}-picture grid with fresh identifiers. Existing cards keep their positions. Linked and jump dependencies are included; imported history, phrases and settings are excluded.</p>
            {appendSummary.closure && <p>{appendSummary.closure.cardIds.size.toLocaleString()} placements · {appendSummary.closure.dependencyCount.toLocaleString()} dependency placements · {appendSummary.closure.mediaIds.length} referenced local media files.</p>}
            {appendSummary.error && <p className="notice">{appendSummary.error}</p>}
            {preview.board.grid !== board.grid && <p className="notice">This backup uses {preview.board.grid} pictures per screen. Switch the current profile to that grid before appending.</p>}
            {currentLinkedContext && <p className="notice">Open the original folder before appending. A linked occurrence shares its contents.</p>}
            <button className="primary" disabled={busy || !appendSummary.closure || preview.board.grid !== board.grid || !!currentLinkedContext} onClick={() => void run(async () => {
              const before = board; const saved = await repository.appendFolderBackup(board, preview.backup!, destination);
              setLastAppend({ before, revision: saved.revision }); setPreview(undefined);
              if (onCommitted) await onCommitted(saved); else await onOpenProfile(saved);
              onNotice('Folder appended. Existing card positions and profile settings were preserved.'); await refresh();
            })}>Append folder here</button></>}
          <button disabled={busy} onClick={() => setPreview(undefined)}>Discard preview</button>
        </div>}
        {lastAppend && lastAppend.before.id === board.id && <div className="button-row"><button disabled={busy || board.revision !== lastAppend.revision} onClick={() => void run(async () => {
          await onSave({ ...lastAppend.before, revision: lastAppend.revision }); setLastAppend(undefined); onNotice('Folder append undone. Media remains available in recovery snapshots.');
        })}>Undo last folder append</button>{board.revision !== lastAppend.revision && <small>Undo is unavailable after another profile change.</small>}</div>}
      </>}
      {tab === 'storage' && <>
        {resourcePanel}
        <h3>Local browser storage</h3><p>{storage.usage !== undefined ? `${size(storage.usage)} used` : 'Usage estimate unavailable'}{storage.quota !== undefined ? ` of approximately ${size(storage.quota)}` : ''}.</p>
        <p>Persistence: {storage.persisted ? 'granted' : 'not granted'}. Browser data can still be removed by the device owner. A downloaded backup is your recovery copy.</p>
        <div className="button-row"><button disabled={busy || storage.persisted || !navigator.storage?.persist} onClick={() => void run(async () => { const granted = await navigator.storage.persist(); await refresh(); onNotice(granted ? 'Persistent storage granted.' : 'The browser did not grant persistent storage. Keep downloaded backups.'); })}>Request persistent storage</button><button disabled={busy} onClick={() => void run(refresh)}>Refresh usage</button><button disabled={busy} onClick={() => void run(exportCurrent)}>Download backup</button></div>
        <h3>This profile</h3><p>{Object.keys(board.placements).length.toLocaleString()} placements · {board.phrases.length} saved phrases · {media.length} local media files ({size(media.reduce((sum, item) => sum + item.size, 0))})</p>
        <p>{board.source?.kind === 'starter' ? 'PIXIE starter pack: original example vocabulary using emoji. Commercial symbols and recordings are not included.' : board.source?.notice}</p>
        <details><summary>Local media inventory</summary><ul>{media.map(item => <li key={item.id}>{item.mime} · {size(item.size)} · {item.id}</li>)}</ul></details>
      </>}
    </div>
    {busy && <p role="status">{progress?.message ?? 'Working…'}</p>}
    {busy && controller.current && <button onClick={() => controller.current?.abort()}>Cancel active import</button>}
  </section>;
}
