import { bus } from '@/core/EventBus';
import type { DeathCause } from '@/types';

/**
 * What the Oracle knows about how the current level is going.
 *
 * Plain data so the prompt builder and the offline fallback can be unit-tested
 * without Phaser. Counters are per level and survive death restarts.
 */
export interface LevelStats {
  levelId: string;
  levelName: string;
  deaths: number;
  hurts: number;
  falls: number;
  hazardDeaths: number;
  flips: number;
  blockedFlips: number;
  packets: number;
  /** Tile column where the player died most often, or null. */
  hotspotColumn: number | null;
  /** Deaths at the hotspot column (±2 tiles). */
  hotspotDeaths: number;
  /** Seconds since the level was first entered (not reset by deaths). */
  seconds: number;
}

const TILE = 32;

class RunStatsTracker {
  private stats: Omit<LevelStats, 'seconds' | 'hotspotColumn' | 'hotspotDeaths'> = {
    levelId: '',
    levelName: '',
    deaths: 0,
    hurts: 0,
    falls: 0,
    hazardDeaths: 0,
    flips: 0,
    blockedFlips: 0,
    packets: 0,
  };
  private deathColumns: number[] = [];
  private enteredAt = Date.now();
  private started = false;

  /** Subscribe to the bus once. Safe to call repeatedly. */
  start(): void {
    if (this.started) return;
    this.started = true;

    bus.on('level:started', ({ levelId, name }) => {
      if (levelId === this.stats.levelId) return; // a death restart, keep counting
      this.resetFor(levelId, name);
    });
    bus.on('level:complete', ({ levelId }) => {
      // Next attempt at this level starts fresh.
      if (levelId === this.stats.levelId) this.resetFor('', '');
    });
    bus.on('player:died', ({ x, cause }) => this.recordDeath(x, cause));
    bus.on('player:hurt', () => {
      this.stats.hurts += 1;
    });
    bus.on('bit:flipped', () => {
      this.stats.flips += 1;
    });
    bus.on('bit:blocked', () => {
      this.stats.blockedFlips += 1;
    });
    bus.on('packet:collected', () => {
      this.stats.packets += 1;
    });
  }

  resetFor(levelId: string, levelName: string): void {
    this.stats = {
      levelId,
      levelName,
      deaths: 0,
      hurts: 0,
      falls: 0,
      hazardDeaths: 0,
      flips: 0,
      blockedFlips: 0,
      packets: 0,
    };
    this.deathColumns = [];
    this.enteredAt = Date.now();
  }

  recordDeath(x: number, cause?: DeathCause): void {
    this.stats.deaths += 1;
    if (cause === 'fall') this.stats.falls += 1;
    if (cause === 'hazard') this.stats.hazardDeaths += 1;
    this.deathColumns.push(Math.floor(x / TILE));
  }

  snapshot(): LevelStats {
    const { column, count } = findHotspot(this.deathColumns);
    return {
      ...this.stats,
      hotspotColumn: column,
      hotspotDeaths: count,
      seconds: Math.round((Date.now() - this.enteredAt) / 1000),
    };
  }
}

/** The column with the most deaths within ±2 tiles. Pure, for tests. */
export function findHotspot(columns: number[]): { column: number | null; count: number } {
  let best: number | null = null;
  let bestCount = 0;
  for (const c of columns) {
    const count = columns.filter((other) => Math.abs(other - c) <= 2).length;
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return { column: best, count: bestCount };
}

export const runStats = new RunStatsTracker();
