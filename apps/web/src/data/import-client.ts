import { type Board, type Progress, type RawRow, type ImportOptions, type WebBackup, DataValidationError, MAX_BACKUP_BYTES, parseBackup as parseDomainBackup, parseSettings } from '@avaz/domain';

export const MAX_SQLITE_BYTES = 64 * 1024 * 1024;
export async function importSQLite(file: File, settings: RawRow | string = {}, onProgress?: (progress: Progress) => void, options: ImportOptions & { signal?: AbortSignal } = {}): Promise<Board> {
  if (file.size > MAX_SQLITE_BYTES) throw new DataValidationError('SQLite file exceeds 64 MiB.');
  const parsedSettings = parseSettings(settings);
  const bytes = await file.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0, 16)) !== 'SQLite format 3\0') throw new DataValidationError('Choose a decoded SQLite database, or use the Android AAC backup importer for an encrypted archive.');
  if (options.signal?.aborted) throw new DOMException('Import canceled', 'AbortError');
  const worker = new Worker(new URL('./sqlite-import.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const finish = () => { worker.terminate(); options.signal?.removeEventListener('abort', cancel); };
    const cancel = () => { finish(); reject(new DOMException('Import canceled', 'AbortError')); };
    options.signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = event => {
      if (event.data.type === 'progress') onProgress?.(event.data.progress);
      if (event.data.type === 'result') { finish(); resolve(event.data.board); }
      if (event.data.type === 'error') { finish(); reject(new DataValidationError(event.data.message)); }
    };
    worker.onerror = event => { finish(); reject(new Error(event.message || 'Vocabulary import worker failed')); };
    const { signal: _signal, ...importOptions } = options;
    worker.postMessage({ bytes, settings: parsedSettings, options: { sourceName: file.name, name: file.name.replace(/\.[^.]+$/, ''), ...importOptions } }, [bytes]);
  });
}
export async function parseBackup(input: File | string | Uint8Array): Promise<WebBackup> {
  if (typeof File !== 'undefined' && input instanceof File) {
    if (input.size > MAX_BACKUP_BYTES) throw new DataValidationError('Backup exceeds 128 MiB');
    return parseDomainBackup(new Uint8Array(await input.arrayBuffer()));
  }
  return parseDomainBackup(input as string | Uint8Array);
}
