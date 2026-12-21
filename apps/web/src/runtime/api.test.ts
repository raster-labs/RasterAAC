import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from './api';

test('api() omits content-type on bodyless GET and DELETE requests and sets JSON content-type when a body is sent', async () => {
  const seen: { method?: string; headers: Record<string, string> }[] = [];
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.push({ method: init?.method, headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  await api('/api/profiles', {}, mockFetch);
  await api('/api/profiles/123', { method: 'DELETE' }, mockFetch);
  await api('/api/profiles', { method: 'POST', body: JSON.stringify({ name: 'Test' }) }, mockFetch);

  assert.equal(seen[0].headers['content-type'], undefined);
  assert.equal(seen[1].headers['content-type'], undefined);
  assert.equal(seen[2].headers['content-type'], 'application/json');
});
