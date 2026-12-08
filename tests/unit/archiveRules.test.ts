import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIREWALL,
  firewallPhase,
  parseFirewallTiming,
  packetGate,
  pickBlinkTarget,
} from '@/utils/archiveRules';

describe('firewallPhase', () => {
  const timing = { onMs: 1000, offMs: 1000, offsetMs: 0, warnMs: 300 };

  it('cycles off -> warn -> on', () => {
    expect(firewallPhase(0, timing)).toBe('off');
    expect(firewallPhase(699, timing)).toBe('off');
    expect(firewallPhase(700, timing)).toBe('warn');
    expect(firewallPhase(999, timing)).toBe('warn');
    expect(firewallPhase(1000, timing)).toBe('on');
    expect(firewallPhase(1999, timing)).toBe('on');
    expect(firewallPhase(2000, timing)).toBe('off');
  });

  it('applies the offset so beams can alternate', () => {
    expect(firewallPhase(0, { ...timing, offsetMs: 1000 })).toBe('on');
    expect(firewallPhase(1000, { ...timing, offsetMs: 1000 })).toBe('off');
  });

  it('handles always-on, zero periods, and negative time', () => {
    expect(firewallPhase(123, { ...timing, offMs: 0 })).toBe('on');
    expect(firewallPhase(123, { onMs: 0, offMs: 0, offsetMs: 0, warnMs: 0 })).toBe('off');
    expect(firewallPhase(-300, timing)).toBe('on');
  });

  it('never warns for longer than the off time', () => {
    const short = { onMs: 500, offMs: 100, offsetMs: 0, warnMs: 900 };
    expect(firewallPhase(0, short)).toBe('warn');
    expect(firewallPhase(100, short)).toBe('on');
  });
});

describe('parseFirewallTiming', () => {
  it('reads numbers and falls back per field', () => {
    expect(parseFirewallTiming({ onMs: 800, offMs: 'x', offsetMs: -5 })).toEqual({
      onMs: 800,
      offMs: DEFAULT_FIREWALL.offMs,
      offsetMs: DEFAULT_FIREWALL.offsetMs,
      warnMs: DEFAULT_FIREWALL.warnMs,
    });
  });
});

describe('pickBlinkTarget', () => {
  const everywhere = () => true;

  it('jumps the full distance toward the player when there is room', () => {
    expect(pickBlinkTarget(100, 400, 96, 52, everywhere)).toBe(196);
    expect(pickBlinkTarget(400, 100, 96, 52, everywhere)).toBe(304);
  });

  it('stops short instead of landing on the player', () => {
    // player 100 px away, gap 52: the furthest legal landing is 48 px or less
    expect(pickBlinkTarget(100, 200, 96, 52, everywhere)).toBe(148);
  });

  it('steps back from pits and walls, or gives up', () => {
    const floorUntil250 = (x: number) => x <= 150;
    expect(pickBlinkTarget(100, 400, 96, 52, floorUntil250)).toBe(148);
    expect(pickBlinkTarget(100, 400, 96, 52, () => false)).toBeNull();
  });
});

describe('packetGate', () => {
  it('only lets the next letter in the word be taken', () => {
    // D-E-C-O-D-E with nothing collected yet
    expect(packetGate(0, 0)).toBe('next');
    expect(packetGate(1, 0)).toBe('locked');
    expect(packetGate(5, 0)).toBe('locked');
  });

  it('moves along the word as letters are collected', () => {
    expect(packetGate(0, 2)).toBe('done');
    expect(packetGate(2, 2)).toBe('next');
    expect(packetGate(3, 2)).toBe('locked');
  });
});
