/**
 * Pure rules for the Corrupted Archive entities. No Phaser, so they are
 * unit-tested in plain Node (see tests/unit/archiveRules.test.ts).
 */

export type FirewallPhase = 'off' | 'warn' | 'on';

export interface FirewallTiming {
  onMs: number;
  offMs: number;
  /** Shift this beam's cycle so neighbouring beams can alternate. */
  offsetMs: number;
  /** Flicker before the beam turns on. Taken from the end of the off time. */
  warnMs: number;
}

export const DEFAULT_FIREWALL: FirewallTiming = {
  onMs: 1400,
  offMs: 1600,
  offsetMs: 0,
  warnMs: 450,
};

/** Which part of its cycle a firewall is in at time `t` (ms). */
export function firewallPhase(t: number, timing: FirewallTiming): FirewallPhase {
  const onMs = Math.max(0, timing.onMs);
  const offMs = Math.max(0, timing.offMs);
  const period = onMs + offMs;
  if (period <= 0) return 'off';
  if (offMs === 0) return 'on';

  const local = (((t + timing.offsetMs) % period) + period) % period;
  if (local < offMs) {
    const warnStart = offMs - Math.min(timing.warnMs, offMs);
    return local >= warnStart ? 'warn' : 'off';
  }
  return 'on';
}

/** Read firewall timing from loose level JSON, falling back per field. */
export function parseFirewallTiming(spec: Record<string, unknown>): FirewallTiming {
  const num = (key: string, fallback: number) => {
    const value = Number(spec[key]);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return {
    onMs: num('onMs', DEFAULT_FIREWALL.onMs),
    offMs: num('offMs', DEFAULT_FIREWALL.offMs),
    offsetMs: num('offsetMs', DEFAULT_FIREWALL.offsetMs),
    warnMs: num('warnMs', DEFAULT_FIREWALL.warnMs),
  };
}

/**
 * Where a Bug should blink to, or null to stay put.
 *
 * It jumps `distance` px toward the player but never lands closer than
 * `minGap` px to them (no unfair spawn-on-top), and only onto open floor.
 * The candidates step back toward the bug until one is valid.
 */
export function pickBlinkTarget(
  fromX: number,
  playerX: number,
  distance: number,
  minGap: number,
  isOpenFloor: (x: number) => boolean,
  step = 16,
): number | null {
  const dir = playerX >= fromX ? 1 : -1;
  for (let d = distance; d >= step; d -= step) {
    const x = fromX + dir * d;
    const gap = (playerX - x) * dir; // >0: still in front of the player
    if (gap < minGap) continue;
    if (isOpenFloor(x)) return x;
  }
  return null;
}

/** Where a Decode Packet stands in its level's word. */
export type PacketGate = 'done' | 'next' | 'locked';

/**
 * Packets must be decoded in order: the packet at `index` (its position in
 * the level's word) can only be taken once every packet before it is.
 */
export function packetGate(index: number, collected: number): PacketGate {
  if (index < collected) return 'done';
  return index === collected ? 'next' : 'locked';
}
