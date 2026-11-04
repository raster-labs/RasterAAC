import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeAuthUiIntent, rememberAuthUiIntent } from './auth-ui-intent';

function storage() { const rows = new Map<string, string>(); return { rows, getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => { rows.set(key, value); }, removeItem: (key: string) => { rows.delete(key); } }; }
test('authentication return intent is one-shot, same-account, bounded in time and constrained by current grants', () => {
  const store = storage(), profiles = [{ id: 'p', role: 'owner' }];
  rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000);
  assert.deepEqual(consumeAuthUiIntent('a', profiles, store, 2000), { profileId: 'p', tab: 'Sharing' });
  assert.equal(consumeAuthUiIntent('a', profiles, store, 2000), undefined);
  rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000); assert.equal(consumeAuthUiIntent('b', profiles, store, 2000), undefined); assert.equal(store.rows.size, 0);
  for (const now of [999, 601001]) { rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000); assert.equal(consumeAuthUiIntent('a', profiles, store, now), undefined); }
  rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000); assert.deepEqual(consumeAuthUiIntent('a', [{ id: 'p', role: 'caregiver' }], store, 2000), { profileId: 'p', tab: 'Account' });
  rememberAuthUiIntent('a', 'p', 'Activity', store, 1000); assert.deepEqual(consumeAuthUiIntent('a', [{ id: 'p', role: 'auditor' }], store, 2000), { profileId: 'p', tab: 'Activity' });
  rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000); assert.deepEqual(consumeAuthUiIntent('a', [], store, 2000), { profileId: '', tab: 'Account' });
});
test('malformed or unavailable session storage cannot interrupt authentication or invent a mutation', () => {
  const store = storage();
  for (const raw of ['null', '{', JSON.stringify({ version: 1, accountId: 'a', profileId: {}, tab: 'Sharing', createdAt: 1000 }), JSON.stringify({ version: 1, accountId: 'a', profileId: 'p', tab: 'Delete', createdAt: 1000 })]) {
    store.setItem('aac-auth-ui-intent', raw); assert.equal(consumeAuthUiIntent('a', [{ id: 'p', role: 'owner' }], store, 2000), undefined);
  }
  const unavailable = { getItem: () => { throw Error('denied'); }, setItem: () => { throw Error('denied'); }, removeItem: () => { throw Error('denied'); } };
  assert.doesNotThrow(() => rememberAuthUiIntent('a', 'p', 'Account', unavailable)); assert.equal(consumeAuthUiIntent('a', [], unavailable), undefined);
  rememberAuthUiIntent('a', 'p', 'Sharing', store, 1000); assert.deepEqual(Object.keys(JSON.parse([...store.rows.values()][0])).sort(), ['accountId', 'createdAt', 'profileId', 'tab', 'version']);
});
