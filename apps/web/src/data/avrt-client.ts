import { type WebBackup, type Progress, DataValidationError } from '@avaz/domain';
import { AVRT_LIMITS } from './avrt-archive';

export async function inspectAvrt(file: File, password: string, options: { signal?: AbortSignal; onProgress?: (progress: Progress) => void } = {}): Promise<WebBackup> {
  if (!file.size || file.size > AVRT_LIMITS.archive) throw new DataValidationError('Choose an AVRT archive up to 128 MiB.');
  const key = new TextEncoder().encode(password);
  if (key.length > AVRT_LIMITS.password) throw new DataValidationError('The supplied password exceeds 256 UTF-8 bytes.');
  const bytes = await file.arrayBuffer();
  if (options.signal?.aborted) { key.fill(0); throw new DOMException('Archive import canceled', 'AbortError'); }
  const worker = new Worker(new URL('./avrt-import.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const finish = () => { clearTimeout(timeout); worker.terminate(); options.signal?.removeEventListener('abort', cancel); };
    const cancel = () => { finish(); reject(new DOMException('Archive import canceled', 'AbortError')); };
    const timeout = setTimeout(() => { finish(); reject(new DataValidationError('Archive inspection timed out. No data was saved; use a decoded export or a smaller archive.')); }, 120_000);
    options.signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = event => {
      if (event.data.type === 'progress') options.onProgress?.(event.data.progress);
      else if (event.data.type === 'result') { finish(); resolve(event.data.backup); }
      else if (event.data.type === 'error') { finish(); reject(new DataValidationError(event.data.message)); }
    };
    worker.onerror = () => { finish(); reject(new DataValidationError('Archive inspection worker failed. No data was saved.')); };
    worker.postMessage({ bytes, password: key, name: file.name }, [bytes, key.buffer]);
  });
}
