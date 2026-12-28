import { describe, expect, it } from 'vitest';
import { cardFaceImage, cardFaceKey } from './cardFaceIcon';
import { cardFaceImages } from '../data/cardFaceIcons';

describe('cardFaceKey', () => {
  it('matches all seven of the user cards by name', () => {
    expect(cardFaceKey('HSBC Red Credit Card')).toBe('red');
    expect(cardFaceKey('Visa Signature')).toBe('visa-signature');
    expect(cardFaceKey('Inmotion')).toBe('inmotion');
    expect(cardFaceKey('AE Explorer')).toBe('ae-explorer');
    expect(cardFaceKey('Red Card')).toBe('red');
    expect(cardFaceKey('MMpower')).toBe('mmpower');
    expect(cardFaceKey('Mox')).toBe('mox');
  });

  it('is case-insensitive and specific tokens win over generic ones', () => {
    expect(cardFaceKey('mmpower')).toBe('mmpower');
    expect(cardFaceKey('HSBC VISA SIGNATURE')).toBe('visa-signature');
    expect(cardFaceKey('CITIC Motion Platinum')).toBe('inmotion');
  });

  it('returns undefined for unknown cards', () => {
    expect(cardFaceKey('Some Other Bank Card')).toBeUndefined();
    expect(cardFaceKey('')).toBeUndefined();
  });
});

describe('cardFaceImage', () => {
  it('returns the embedded photo for matched cards', () => {
    expect(cardFaceImage({ name: 'Mox' })).toBe(cardFaceImages['mox']);
    expect(cardFaceImage({ name: 'HSBC Red Credit Card' })).toBe(cardFaceImages['red']);
    expect(cardFaceImage({ name: 'Red Card' })).toBe(cardFaceImages['red']);
  });

  it('user imageUrl takes priority over auto-match', () => {
    expect(cardFaceImage({ name: 'Mox', imageUrl: 'data:image/png;base64,custom' }))
      .toBe('data:image/png;base64,custom');
  });

  it('unknown card without imageUrl keeps generic fallback', () => {
    expect(cardFaceImage({ name: 'Unknown Card' })).toBeUndefined();
  });

  it('every embedded image is a reasonably sized data URI', () => {
    for (const value of Object.values(cardFaceImages)) {
      expect(value.startsWith('data:image/jpeg;base64,')).toBe(true);
      expect(value.length).toBeLessThan(25_000);
    }
  });
});
