import test from 'node:test';
import assert from 'node:assert/strict';
import type { Location } from './communication';
import { frozenFolderRoute } from './frozen-navigation';

test('a frozen folder preserves the origin path and uses resolved origin identity, not its linked context', () => {
  const route: Location[] = [{ id: 'home', label: 'Home' }, { id: 'original-topic', label: 'Topic alias', linkedContext: 'topic-alias' }];
  const result = frozenFolderRoute(route, { id: 'frozen-target', label: 'Pinned alias', linkedContext: 'pinned-alias' });
  assert.deepEqual(result, [...route, { id: 'frozen-target', label: 'Pinned alias', linkedContext: 'original-topic', frozen: true }]);
  assert.deepEqual(result.slice(0, -1), route, 'Back returns to the full original occurrence');
  assert.equal(route.length, 2, 'The incoming route is unchanged');
});

test('a second frozen folder replaces the complete earlier frozen branch, including normal descendants', () => {
  const origin: Location[] = [{ id: 'home', label: 'Home' }, { id: 'topic', label: 'Topic' }];
  const first = frozenFolderRoute(origin, { id: 'first', label: 'First' });
  const deep: Location[] = [...first, { id: 'child', label: 'Child', linkedContext: 'topic' }, { id: 'nested-link', label: 'Nested link', linkedContext: 'nested-alias' }];
  const result = frozenFolderRoute(deep, { id: 'second', label: 'Second' });
  assert.deepEqual(result, [...origin, { id: 'second', label: 'Second', linkedContext: 'topic', frozen: true }]);
  assert.equal(deep.length, 5, 'Existing navigation state remains available until the caller commits');
  assert.deepEqual(frozenFolderRoute(result, { id: 'second', label: 'Second' }), result, 'Repeated activation does not grow the path');
});

test('missing or corrupt origin fails without constructing an unbound frozen route', () => {
  assert.throws(() => frozenFolderRoute([], { id: 'target', label: 'Target' }), /origin page/);
  assert.throws(() => frozenFolderRoute([{ id: 'orphan', label: 'Orphan', frozen: true }], { id: 'target', label: 'Target' }), /origin page/);
});
