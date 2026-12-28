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

// Image candidates in priority order: a user-set imageUrl first (it wins
// when it actually loads), then the embedded real card-face photo matched
// by name. Renderers walk this list on load error so a stale custom path
// falls back to the embedded face instead of a broken-image glyph.
// Empty = keep generic icon.
export function cardFaceSources(card: { name: string; imageUrl?: string }): string[] {
  const sources: string[] = [];
  if (card.imageUrl) sources.push(card.imageUrl);
  const key = cardFaceKey(card.name);
  const embedded = key ? cardFaceImages[key] : undefined;
  if (embedded && !sources.includes(embedded)) sources.push(embedded);
  return sources;
}

export function cardFaceImage(card: { name: string; imageUrl?: string }): string | undefined {
  return cardFaceSources(card)[0];
}
