import { useEffect, useRef, useState } from 'react';
import type { Progress, WebBackup } from '@avaz/domain';
import { inspectAvrt } from '../data/avrt-client';
import { Field } from './common';

export interface AvrtImportProps { disabled?: boolean; onPreview: (backup: WebBackup) => void; onBusyChange?: (busy: boolean) => void }
/** Inspection only. The parent owns explicit new-profile confirmation and atomic storage. */
export function AvrtImport({ disabled = false, onPreview, onBusyChange }: AvrtImportProps) {
  const [file, setFile] = useState<File>(), [password, setPassword] = useState(''), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [progress, setProgress] = useState<Progress>();
  const controller = useRef<AbortController | undefined>(undefined), mounted = useRef(true);
  const busyCallback = useRef(onBusyChange); busyCallback.current = onBusyChange;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); busyCallback.current?.(false); }; }, []);
  async function inspect() {
    if (!file || busy || disabled) return;
    const abort = new AbortController(); controller.current = abort; setBusy(true); onBusyChange?.(true); setError(''); setProgress(undefined);
    const supplied = password; setPassword('');
    try { const backup = await inspectAvrt(file, supplied, { signal: abort.signal, onProgress: item => { if (mounted.current) setProgress(item); } }); if (mounted.current && !abort.signal.aborted) onPreview(backup); }
    catch (reason) { if (mounted.current) setError(reason instanceof DOMException && reason.name === 'AbortError' ? 'Inspection canceled. Nothing was saved.' : reason instanceof Error ? reason.message : 'Archive inspection failed.'); }
    finally { controller.current = undefined; if (mounted.current) { setBusy(false); setProgress(undefined); onBusyChange?.(false); } }
  }
  return <section aria-labelledby="avrt-import-heading">
    <h3 id="avrt-import-heading">Import an Android AAC backup</h3>
    <p>Choose an AVRT archive and enter its password if encrypted. Files are checked on this device; the password is used only for this inspection. This app does not supply or recover an unknown password.</p>
    <Field label="Android AAC backup (.avrt)"><input type="file" accept=".avrt,.zip,application/zip" disabled={disabled || busy} onChange={event => { setFile(event.target.files?.[0]); setError(''); }}/></Field>
    <Field label="Archive password" hint="Leave empty only for an unencrypted archive. It is cleared when inspection starts."><input type="password" value={password} autoComplete="off" spellCheck={false} disabled={disabled || busy} onChange={event => setPassword(event.target.value)}/></Field>
    <div className="button-row"><button disabled={disabled || busy || !file} onClick={() => void inspect()}>Inspect AVRT archive</button>{busy && <button onClick={() => controller.current?.abort()}>Cancel archive inspection</button>}</div>
    {progress && <p role="status">{progress.message ?? progress.phase} ({progress.completed}/{progress.total})</p>}
    {error && <p role="alert" className="notice">{error}</p>}
    <p><small>Supports traditional ZIP encryption and stored/DEFLATE entries, up to 128 MiB compressed and expanded, with a 64 MiB database. AES ZIP, ZIP64 and unsupported attachments are refused. Missing pictures and recordings remain explicit. Inspection creates a preview; it does not replace your profile.</small></p>
  </section>;
}
