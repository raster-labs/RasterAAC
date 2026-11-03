import { type Board, type Card } from '@avaz/domain';
import { editText } from './text';
import { captionCard } from './captions';

export interface Prediction { word: string; card?: Card }
export interface PredictionVocabulary { words: Map<string, Card> }
const normal = (value: string) => value.normalize('NFC').toLocaleLowerCase();

/** Local vocabulary ranking is a web adaptation, not the original phonetic corpus. */
export function predictionVocabulary(board: Board): PredictionVocabulary {
  const words = new Map<string, Card>();
  for (const original of Object.values(board.placements)) {
    const card = captionCard(board, original);
    if (card.grid !== board.grid || card.kind !== 'word' || card.hidden) continue;
    const key = normal(card.label);
    if (!words.has(key)) words.set(key, card);
  }
  return { words };
}

export function localPredictions(board: Board, beforeCaret: string, vocabulary = predictionVocabulary(board)): Prediction[] {
  if (board.settings.prediction_on === false) return [];
  const terms = normal(beforeCaret).split(/\s+/);
  const prefix = terms.at(-1) ?? '';
  const previous = terms.at(-2) ?? '';
  if (prefix ? board.settings.current_word_prediction_on === false : board.settings.next_word_prediction_on === false) return [];
  const scores = new Map<string, { word: string; score: number }>();
  const add = (word: string, score: number) => {
    const key = normal(word);
    if (!key || key === prefix || (prefix && !key.startsWith(prefix))) return;
    const existing = scores.get(key);
    scores.set(key, { word: existing?.word ?? word, score: (existing?.score ?? 0) + score });
  };
  if (prefix) for (const card of vocabulary.words.values()) add(card.label, 1);
  for (const phrase of [...board.phrases, ...(board.history ?? [])]) {
    const words = phrase.text.trim().split(/\s+/);
    for (let index = 0; index < words.length; index++) {
      // Empty text suggests sentence starters, not every term of every phrase.
      if (previous ? normal(words[index - 1] ?? '') === previous : index === 0) add(words[index], 3);
    }
  }
  return [...scores.values()].sort((a, b) => b.score - a.score || a.word.localeCompare(b.word)).slice(0, 6)
    .map(({ word }) => ({ word, card: vocabulary.words.get(normal(word)) }));
}

export function insertPrediction(text: string, start: number, end: number, word: string) {
  start = Math.max(0, Math.min(text.length, start));
  end = Math.max(start, Math.min(text.length, end));
  if (start === end) {
    const prefixStart = text.slice(0, start).search(/\S*$/);
    // Complete the entire word when the caret is inside it; preserve the following words.
    if (prefixStart < start) end += text.slice(end).match(/^\S*/)?.[0].length ?? 0;
    start = prefixStart;
  }
  const space = /\s/.test(text[end] ?? '') ? '' : ' ';
  return editText(text, start, end, word + space);
}
