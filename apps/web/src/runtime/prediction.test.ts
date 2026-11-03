import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile } from '@avaz/domain';
import { localPredictions, insertPrediction } from './prediction';

test('current and next predictions are independently gated; starters use phrase starts', () => {
  const board = createStarterProfile();
  board.phrases = [{ id: '1', text: 'I want water' }, { id: '2', text: 'I want juice' }];
  assert.deepEqual(localPredictions(board, '').map(p => p.word), ['I']);
  assert.ok(localPredictions(board, 'I want ').some(p => p.word === 'water'));
  board.settings.current_word_prediction_on = false;
  assert.deepEqual(localPredictions(board, 'I want w'), []);
  assert.ok(localPredictions(board, 'I want ').length > 0);
  board.settings.current_word_prediction_on = true;
  board.settings.next_word_prediction_on = false;
  assert.deepEqual(localPredictions(board, 'I want '), []);
  assert.ok(localPredictions(board, 'I want w').some(p => p.word === 'water'));
  board.settings.prediction_on = false;
  assert.deepEqual(localPredictions(board, 'w'), []);
});

test('prediction pictures bind a visible word in the selected grid and preserve casing', () => {
  const board = createStarterProfile();
  board.phrases = [{ id: '1', text: 'I want WATER' }];
  const result = localPredictions(board, 'I want w').find(p => p.word.toLowerCase() === 'water');
  assert.ok(result?.card);
  assert.equal(result.card.grid, board.grid);
  assert.equal(result.card.kind, 'word');
  assert.equal(localPredictions(board, 'I want w').filter(p => p.word.toLowerCase() === 'water').length, 1);
});

test('prediction insertion handles a caret inside a word, a selected phrase and existing whitespace', () => {
  assert.equal(insertPrediction('I want wter today', 8, 8, 'water').text, 'I want water today');
  assert.equal(insertPrediction('I want juice today', 7, 12, 'water').text, 'I want water today');
  assert.deepEqual(insertPrediction('I want w', 8, 8, 'water'), { text: 'I want water ', caret: 13 });
  assert.equal(insertPrediction('I want  today', 7, 7, 'water').text, 'I want water today');
});
