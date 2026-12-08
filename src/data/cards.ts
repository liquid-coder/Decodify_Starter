/**
 * Cipher Cards: one hidden in every level. NULL sealed the Archive's core
 * in the Vault, which opens only with all five. Finishing 2-3 with every
 * card plays the true ending; with cards missing, the Vault stays shut.
 */

/** Levels that hide a card, in story order (card 1 .. card 5). */
export const CARD_LEVELS = ['1-1', '1-2', '2-1', '2-2', '2-3'] as const;

export const CARD_TOTAL = CARD_LEVELS.length;

/** 1-based card number for a level, or 0 if the level has no card. */
export function cardNumber(levelId: string): number {
  return (CARD_LEVELS as readonly string[]).indexOf(levelId) + 1;
}
