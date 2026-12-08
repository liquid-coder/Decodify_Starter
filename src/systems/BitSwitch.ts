import type { BitState, TileKind } from '../types';

/**
 * Bit Flip rules, with no Phaser in sight so they can be unit-tested.
 *
 * A level can contain two sets of blocks: `bit0` and `bit1`. Exactly one set
 * is solid at a time. Pressing Flip swaps which one, unless a cooldown is
 * running or the caller reports that the incoming set would crush the player.
 */

/** Is a tile of this kind solid while the switch is in `state`? */
export function isBitSolid(kind: TileKind | null, state: BitState): boolean {
  if (kind === 'bit0') return state === 0;
  if (kind === 'bit1') return state === 1;
  return false;
}

/** The tile kind that is solid in `state`. */
export function activeBitKind(state: BitState): 'bit0' | 'bit1' {
  return state === 0 ? 'bit0' : 'bit1';
}

export function otherBit(state: BitState): BitState {
  return state === 0 ? 1 : 0;
}

export type FlipOutcome = 'flipped' | 'cooldown' | 'blocked';

export class BitSwitch {
  private lastFlipAt = -Infinity;

  constructor(
    public state: BitState = 0,
    /** Minimum time between flips, in ms. Stops accidental double taps. */
    readonly cooldownMs = 180,
  ) {}

  /**
   * Try to flip at time `now` (ms).
   * `wouldCrush` is asked about the *incoming* state; return true to refuse.
   */
  tryFlip(now: number, wouldCrush: (incoming: BitState) => boolean = () => false): FlipOutcome {
    if (now - this.lastFlipAt < this.cooldownMs) return 'cooldown';
    const incoming = otherBit(this.state);
    if (wouldCrush(incoming)) {
      // A refused flip still starts the cooldown so mashing does not spam feedback.
      this.lastFlipAt = now;
      return 'blocked';
    }
    this.state = incoming;
    this.lastFlipAt = now;
    return 'flipped';
  }
}
