import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeployment, readDeployment } from './deployment';

const descriptor = { mode: 'ip-local', brand: 'Raster Voice', accountAccess: false };
const json = (body: string, headers: Record<string, string> = {}) => new Response(body, { headers: { 'content-type': 'application/json', ...headers } });
const from = (response: Response) => (async () => response) as typeof fetch;

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
}

test('deployment metadata selects only the known local mode and never carries supplied links or markup', () => {
  assert.deepEqual(parseDeployment({ ...descriptor, appOrigin: 'javascript:alert(1)', setupUrl: 'https://untrusted.invalid', message: '<script>' }), descriptor);
  assert.deepEqual(parseDeployment({ mode: 'ip-local', brand: 'PIXIE', accountAccess: false }), descriptor);
  for (const value of [null, [], 'ip-local', {}, { ...descriptor, mode: 'other' }, { ...descriptor, brand: '<img>' }, { ...descriptor, accountAccess: 'false' }, { ...descriptor, accountAccess: true }]) assert.equal(parseDeployment(value), undefined);
});

test('deployment fetch is bounded, same-origin by construction and never sends credentials or follows redirects', async () => {
  let seen = false;
  assert.deepEqual(await readDeployment((async (url, options) => {
    seen = true;
    assert.equal(url, '/deployment.json');
    assert.equal(options?.credentials, 'omit');
    assert.equal(options?.cache, 'no-store');
    assert.equal(options?.redirect, 'error');
    assert.ok(options?.signal instanceof AbortSignal);
    return json(JSON.stringify(descriptor));
  }) as typeof fetch), descriptor);
  assert.equal(seen, true);
});

test('missing, offline, HTML fallback, malformed and oversized metadata never block local use', async () => {
  const responses = [
    new Response(null, { status: 404 }),
    new Response('<html>SPA fallback</html>', { headers: { 'content-type': 'text/html' } }),
    json('{'), json(JSON.stringify(descriptor), { 'content-length': '4097' }),
    json(' '.repeat(4097)), json(JSON.stringify(descriptor), { 'content-length': '-1' }),
  ];
  for (const response of responses) assert.equal(await readDeployment(from(response)), undefined);
  assert.equal(await readDeployment((async () => { throw new TypeError('offline'); }) as typeof fetch), undefined);
});

test('verified ip-local mode persists across offline launch and clears on non-local response', async () => {
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true, writable: true });
  try {
    assert.deepEqual(await readDeployment(from(json(JSON.stringify(descriptor)))), descriptor);
    assert.deepEqual(await readDeployment((async () => { throw new TypeError('offline'); }) as typeof fetch), descriptor);
    assert.equal(await readDeployment(from(new Response(null, { status: 404 }))), undefined);
    assert.equal(await readDeployment((async () => { throw new TypeError('offline'); }) as typeof fetch), undefined);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true, writable: true });
  }
});

test('streamed metadata is cancelled when the byte bound is crossed even without Content-Length', async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(4097)); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'application/json' } });
  assert.equal(await readDeployment(from(response)), undefined);
  assert.equal(cancelled, true);
});
