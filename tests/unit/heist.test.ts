import { describe, expect, it } from 'vitest';
import { noteFreq, parseBar } from '@/audio/music';
import { CARD_LEVELS, CARD_TOTAL, cardNumber } from '@/data/cards';
import { sealedEnding } from '@/data/story';
import { SaveManager, type StorageLike } from '@/systems/SaveManager';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('Cipher Cards', () => {
  it('numbers one card per level in story order', () => {
    expect(CARD_TOTAL).toBe(5);
    expect(cardNumber('1-1')).toBe(1);
    expect(cardNumber('2-3')).toBe(5);
    expect(cardNumber('9-9')).toBe(0);
  });

  it('saves found cards, ignores duplicates, and survives a reload', () => {
    const storage = memoryStorage();
    const save = new SaveManager(storage);
    expect(save.addCard('2-1')).toBe(true);
    expect(save.addCard('2-1')).toBe(false);
    expect(save.cardCount(CARD_LEVELS)).toBe(1);
    expect(new SaveManager(storage).hasCard('2-1')).toBe(true);
  });

  it('forgets cards on reset', () => {
    const save = new SaveManager(memoryStorage());
    save.addCard('1-1');
    save.reset();
    expect(save.cardCount(CARD_LEVELS)).toBe(0);
  });

  it('sealed ending names every missing card', () => {
    const chapter = sealedEnding(3, 5, [
      { number: 2, levelId: '1-2', levelName: 'The Toolkit' },
      { number: 4, levelId: '2-2', levelName: 'Firewall Corridor' },
    ]);
    const text = chapter.lines.map((l) => l.text).join(' ');
    expect(text).toContain('only have 3');
    expect(text).toContain('Card 2 (1-2 The Toolkit)');
    expect(text).toContain('Card 4 (2-2 Firewall Corridor)');
  });
});

describe('music helpers', () => {
  it('converts note names to frequencies', () => {
    expect(noteFreq('A4')).toBeCloseTo(440);
    expect(noteFreq('A3')).toBeCloseTo(220);
    expect(noteFreq('C#5')).toBeCloseTo(554.37, 1);
    expect(noteFreq('nope')).toBe(0);
  });

  it('parses 8th-note bars with rests and holds', () => {
    expect(parseBar('E5 . G5 - - . C6 -')).toEqual([
      { step: 0, note: 'E5', length: 1 },
      { step: 2, note: 'G5', length: 3 },
      { step: 6, note: 'C6', length: 2 },
    ]);
  });
});
