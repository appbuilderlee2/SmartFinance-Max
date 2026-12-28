import { cardFaceImages } from '../data/cardFaceIcons';

// Distinctive tokens first so generic words (visa, red, explorer) never
// steal a match from a more specific card name.
const MATCHERS: Array<[RegExp, string]> = [
  [/mmpower|mm\s*power/i, 'mmpower'],
  [/inmotion|in\s*motion|citic.*motion|motion.*platinum/i, 'inmotion'],
  [/\bmox\b/i, 'mox'],
  [/ae\s*explorer|american\s*express.*explorer|amex.*explorer/i, 'ae-explorer'],
  [/visa\s*signature/i, 'visa-signature'],
  [/hsbc.*\bred\b|\bred\s*card\b/i, 'red'],
];

export function cardFaceKey(name: string): string | undefined {
  const value = (name || '').trim();
  if (!value) return undefined;
  for (const [pattern, key] of MATCHERS) {
    if (pattern.test(value)) return key;
  }
  return undefined;
}

// A user-set imageUrl always wins; otherwise fall back to the embedded
// real card-face photo matched by name. Undefined = keep generic icon.
export function cardFaceImage(card: { name: string; imageUrl?: string }): string | undefined {
  if (card.imageUrl) return card.imageUrl;
  const key = cardFaceKey(card.name);
  return key ? cardFaceImages[key] : undefined;
}
