/** Display metadata only. Server routes remain responsible for account availability. */
export interface LocalDeployment { mode: 'ip-local'; brand: 'Raster Voice'; accountAccess: false }
const localDeployment: LocalDeployment = Object.freeze({ mode: 'ip-local', brand: 'Raster Voice', accountAccess: false });
const acceptedBrands = new Set(['Raster Voice', 'PIXIE']);
const storageKey = 'aac-deployment-mode';
const maximumBytes = 4096;

function readCachedMode(): LocalDeployment | undefined {
  try {
    return globalThis.localStorage?.getItem(storageKey) === 'ip-local' ? localDeployment : undefined;
  } catch {
    return undefined;
  }
}

function writeCachedMode(active: boolean): void {
  try {
    if (active) globalThis.localStorage?.setItem(storageKey, 'ip-local');
    else globalThis.localStorage?.removeItem(storageKey);
  } catch {
    // Private/restricted storage never blocks local communication.
  }
}

export function parseDeployment(value: unknown): LocalDeployment | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const data = value as Record<string, unknown>;
  // Never expose arbitrary deployment text, origins, setup links or other fields to the UI.
  return data.mode === 'ip-local' && typeof data.brand === 'string' && acceptedBrands.has(data.brand) && data.accountAccess === false
    ? localDeployment
    : undefined;
}

export async function readDeployment(fetcher: typeof fetch = fetch): Promise<LocalDeployment | undefined> {
  try {
    const response = await fetcher('/deployment.json', {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { accept: 'application/json' },
    });
    if (!response.ok || response.redirected || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      writeCachedMode(false);
      return undefined;
    }
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximumBytes)) {
      writeCachedMode(false);
      return undefined;
    }
    if (!response.body) {
      writeCachedMode(false);
      return undefined;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > maximumBytes) { await reader.cancel(); writeCachedMode(false); return undefined; }
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = parseDeployment(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    writeCachedMode(Boolean(parsed));
    return parsed;
  } catch {
    // Retain last verified ip-local mode across offline launches; absent/unsupported never blocks local use.
    return readCachedMode();
  }
}
