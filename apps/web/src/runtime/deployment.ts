/** Display metadata only. Server routes remain responsible for account availability. */
export interface LocalDeployment { mode: 'ip-local'; brand: 'PIXIE'; accountAccess: false }
const localDeployment: LocalDeployment = Object.freeze({ mode: 'ip-local', brand: 'PIXIE', accountAccess: false });
const maximumBytes = 4096;

export function parseDeployment(value: unknown): LocalDeployment | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const data = value as Record<string, unknown>;
  // Never expose arbitrary deployment text, origins, setup links or other fields to the UI.
  return data.mode === 'ip-local' && data.brand === 'PIXIE' && data.accountAccess === false ? localDeployment : undefined;
}

export async function readDeployment(fetcher: typeof fetch = fetch): Promise<LocalDeployment | undefined> {
  try {
    const response = await fetcher('/deployment.json', {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { accept: 'application/json' },
    });
    if (!response.ok || response.redirected || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return undefined;
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximumBytes)) return undefined;
    if (!response.body) return undefined;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > maximumBytes) { await reader.cancel(); return undefined; }
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return parseDeployment(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch {
    // Absent, offline or unsupported metadata never blocks local communication.
    return undefined;
  }
}
