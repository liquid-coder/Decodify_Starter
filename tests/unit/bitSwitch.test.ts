import { describe, expect, it } from 'vitest';
import { BitSwitch, activeBitKind, isBitSolid, otherBit } from '@/systems/BitSwitch';
import { validateLevel } from '@/utils/validateLevel';

describe('Bit Flip rules', () => {
  it('makes exactly one bit set solid per state', () => {
    expect(isBitSolid('bit0', 0)).toBe(true);
    expect(isBitSolid('bit1', 0)).toBe(false);
    expect(isBitSolid('bit0', 1)).toBe(false);
    expect(isBitSolid('bit1', 1)).toBe(true);
    expect(isBitSolid('solid', 0)).toBe(false);
    expect(isBitSolid(null, 1)).toBe(false);
    expect(activeBitKind(1)).toBe('bit1');
    expect(otherBit(0)).toBe(1);
  });

  it('flips and respects the cooldown', () => {
    const sw = new BitSwitch(0, 180);
    expect(sw.tryFlip(1000)).toBe('flipped');
    expect(sw.state).toBe(1);
    expect(sw.tryFlip(1100)).toBe('cooldown');
    expect(sw.state).toBe(1);
    expect(sw.tryFlip(1200)).toBe('flipped');
    expect(sw.state).toBe(0);
  });

  it('refuses a flip that would crush the player and keeps the state', () => {
    const sw = new BitSwitch(0, 180);
    const asked: number[] = [];
    const outcome = sw.tryFlip(500, (incoming) => {
      asked.push(incoming);
      return true;
    });
    expect(outcome).toBe('blocked');
    expect(asked).toEqual([1]);
    expect(sw.state).toBe(0);
    // the refusal starts the cooldown too
    expect(sw.tryFlip(600)).toBe('cooldown');
    expect(sw.tryFlip(700)).toBe('flipped');
  });
});

describe('validateLevel with bit blocks', () => {
  const base = {
    id: 'bit-test',
    world: 2,
    name: 'Bit Test',
    playerStart: { x: 1, y: 1 },
    legend: { '#': 'solid', '0': 'bit0', '1': 'bit1' },
    map: ['#####', '#...#', '#.01#', '#####'],
    objects: [{ type: 'goal', x: 3, y: 1 }],
  };

  it('accepts bit0 and bit1 legend kinds', () => {
    expect(validateLevel(base).errors).toEqual([]);
  });

  it('rejects a spawn inside a bit0 block (solid at start)', () => {
    const { errors } = validateLevel({ ...base, playerStart: { x: 2, y: 2 } });
    expect(errors.join('\n')).toContain('bit0');
  });

  it('allows a spawn inside a bit1 block (ghost at start)', () => {
    expect(validateLevel({ ...base, playerStart: { x: 3, y: 2 } }).errors).toEqual([]);
  });
});
