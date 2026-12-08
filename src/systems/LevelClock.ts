/**
 * Level timer for the HUD and the result screen.
 *
 * Time only advances while the GameScene is running (not paused, not on the
 * result screen), and it keeps counting across death restarts so it measures
 * the whole attempt. Menus call `reset()` when a fresh attempt starts.
 */
class LevelClock {
  levelId = '';
  elapsedMs = 0;
  private stopped = false;
  /** The last finished level, for the result screen. */
  lastClear: {
    levelId: string;
    ms: number;
    newBest: boolean;
    packets: number;
    packetTotal: number;
  } | null = null;

  /** Start a fresh attempt at `levelId`. */
  reset(levelId = ''): void {
    this.levelId = levelId;
    this.elapsedMs = 0;
    this.stopped = false;
  }

  /** Called by the HUD every frame the level is actually being played. */
  tick(levelId: string, deltaMs: number): void {
    if (levelId !== this.levelId) this.reset(levelId);
    if (this.stopped) return;
    this.elapsedMs += Math.min(deltaMs, 100); // clamp tab-switch spikes
  }

  /** Freeze the time (level complete). Returns the final time in ms. */
  stop(): number {
    this.stopped = true;
    return this.elapsedMs;
  }
}

/** mm:ss.cc, e.g. 01:07.42 */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 10));
  const cs = total % 100;
  const s = Math.floor(total / 100) % 60;
  const m = Math.floor(total / 6000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

export const levelClock = new LevelClock();
