import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterProfile } from '@avaz/domain';
import { captionCard, searchCaptions } from './captions';
import { cardEffect } from './communication';

test('caption form uses recovered colour categories, preserves base data and distinguishes null from empty', () => {
  const board = createStarterProfile();
  const original = Object.values(board.placements).find(c => c.grid === board.grid && c.label === 'happy')!;
  const card = { ...original, audio: 'custom pronunciation', extra: { tagNameFemale: 'contenta', tagNameMale: null, tagNameNeutral: '' } };
  board.placements[card.id] = card;
  board.settings.child_gender = 'female';
  assert.equal(captionCard(board, card).label, 'contenta');
  assert.equal(card.label, 'happy');
  assert.equal(captionCard(board, { ...card, color: 'noun', partOfSpeech: 'adjective' }).label, 'happy');
  assert.equal(searchCaptions(board, 'contenta')[0]?.id, card.id);
  assert.equal(searchCaptions(board, 'happy')[0]?.label, 'contenta');
  const result = cardEffect(board, captionCard(board, card));
  assert.equal(result.token?.text, 'contenta');
  assert.equal(result.token?.sourceText, 'contenta');
  assert.equal(result.speech?.audio, 'custom pronunciation');
  board.settings.child_gender = 'male';assert.equal(captionCard(board, card).label, 'happy');
  board.settings.child_gender = 'neutral';assert.equal(captionCard(board, card).label, '');
  board.settings.child_gender = 'unknown';assert.equal(captionCard(board, card).label, 'happy');
});
