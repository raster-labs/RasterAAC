import { useEffect, useRef, useState } from 'react';
import type { Board } from '@avaz/domain';
import { repository, type RecoveryPreview } from '../data/repository';

export function RecoverySnapshots({ board, busy, run, onOpenProfile, onNotice }: { board: Board; busy: boolean; run: (job: () => Promise<void>) => Promise<void>; onOpenProfile: (board: Board) => Promise<void>; onNotice: (message: string) => void }) {
  const [snapshots, setSnapshots] = useState<Board[]>([]), [preview, setPreview] = useState<RecoveryPreview>(), [error, setError] = useState('');
  const [loading, setLoading] = useState(false), [reload, setReload] = useState(0);
  const current = useRef({ id: board.id, revision: board.revision }); current.current = { id: board.id, revision: board.revision };
  useEffect(() => {
    let active = true; setSnapshots([]); setPreview(undefined); setError(''); setLoading(true);
    void repository.listSnapshots(board.id).then(rows => { if (active) setSnapshots(rows); }).catch(cause => { if (active) setError((cause as Error).message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [board.id, board.revision, reload]);
  return <section aria-label="Local recovery revisions"><h3>Recover an earlier local revision</h3>
    <p>This device retains the two previous committed revisions. They share browser storage with this profile and can be lost if site data is cleared. Downloaded backups are still needed.</p>
    <button disabled={busy || loading} onClick={() => setReload(value => value + 1)}>Refresh recovery revisions</button>
    {loading && <p role="status">Loading retained revisions…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && !snapshots.length && <p>No earlier local revisions are retained yet.</p>}
    <ul className="library-list">{snapshots.map(snapshot => <li key={snapshot.revision}><div><strong>Revision {snapshot.revision} · {snapshot.name}</strong><small><time dateTime={snapshot.updatedAt}>{new Date(snapshot.updatedAt).toLocaleString()}</time> · {snapshot.grid} pictures per screen</small></div>
      <button disabled={busy} onClick={() => void run(async () => {
        setPreview(undefined); const checked = await repository.previewSnapshot(board.id, snapshot.revision);
        if (current.current.id !== board.id || current.current.revision !== board.revision || checked.currentRevision !== board.revision) throw new Error('The current profile changed. Refresh recovery revisions before restoring.');
        setPreview(checked);
      })}>Preview revision {snapshot.revision}</button></li>)}</ul>
    {preview && <div className="import-preview"><h4>Recovery preview: revision {preview.snapshotRevision}</h4>
      <p>{preview.board.name} · {Object.keys(preview.board.placements).length.toLocaleString()} placements · {preview.board.phrases.length} saved phrases · {preview.board.frozenPanels?.length ?? 0} frozen memberships.</p>
      <p>{preview.mediaCount} required local media files verified · {(preview.mediaBytes / 1024 / 1024).toFixed(2)} MiB. Source data and settings will be retained. Cloud tracking will be cleared from the recovered copy.</p>
      <p>Restore creates and opens a separate profile. The current profile and its retained revisions remain unchanged.</p>
      <button className="primary" disabled={busy} onClick={() => void run(async () => {
        const saved = await repository.restoreSnapshotCopy(preview); await onOpenProfile(saved); onNotice(`Opened a separate recovered copy of revision ${preview.snapshotRevision}.`);
      })}>Restore revision {preview.snapshotRevision} as new profile</button>
      <button disabled={busy} onClick={() => setPreview(undefined)}>Cancel recovery preview</button>
    </div>}
  </section>;
}
