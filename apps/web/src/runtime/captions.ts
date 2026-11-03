import { type Board, type Card } from '@avaz/domain';

const genderedCategories = new Set(['adjective', 'adjective1', 'adjective2', 'phrases', 'phrases1', 'phrases2']);
const keys = { male: 'tagNameMale', female: 'tagNameFemale', neutral: 'tagNameNeutral' } as const;

/** Recovered VocabularyItem.tagName logic; the stored placement caption stays unchanged. */
export function captionCard(board: Board, card: Card): Card {
  const form = board.settings.child_gender;
  if (!genderedCategories.has(card.color ?? '') || typeof form !== 'string' || !Object.hasOwn(keys, form)) return card;
  const value = card.extra?.[keys[form as keyof typeof keys]];
  // Native null falls back while an explicitly empty string is still an override.
  return typeof value === 'string' && value !== card.label ? { ...card, label: value } : card;
}

export function searchCaptions(board: Board, query: string, limit = 100): Card[] {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];
  const start: Card[] = [], other: Card[] = [];
  for (const original of Object.values(board.placements)) {
    if (original.grid !== board.grid || original.hidden) continue;
    const card = captionCard(board, original);
    const labels = [card.label, original.label].map(label => label.toLocaleLowerCase());
    if (labels.some(label => label.startsWith(term))) start.push(card);
    else if (labels.some(label => label.includes(term))) other.push(card);
  }
  return [...start, ...other].slice(0, limit);
}
