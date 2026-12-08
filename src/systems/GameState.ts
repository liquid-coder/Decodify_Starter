import { bus } from '@/core/EventBus';
import type { BitState } from '@/types';

/** Where to respawn after a death, saved by checkpoint terminals. */
export interface CheckpointState {
  levelId: string;
  /** Pixel coordinates. */
  x: number;
  y: number;
  /** Bit Flip state when the checkpoint was touched, restored on respawn. */
  bit: BitState;
}

/**
 * Run state that must survive a scene restart: lives, coins, score.
 *
 * Kept as a module singleton on purpose — restarting the GameScene (death,
 * retry) should not wipe the run.
 */
class GameState {
  lives = 3;
  /** Coins collected across the whole run (shown in the HUD). */
  coins = 0;
  score = 0;
  /** Coins collected in the current level (saved as the level best). */
  levelCoins = 0;
  currentLevelId = '';
  /** Active checkpoint, or null to spawn at the level start. */
  checkpoint: CheckpointState | null = null;

  startRun(levelId: string): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.startLevel(levelId);
  }

  /** Entering a new level keeps lives/score, resets per-level counters. */
  startLevel(levelId: string): void {
    if (this.checkpoint && this.checkpoint.levelId !== levelId) this.checkpoint = null;
    this.currentLevelId = levelId;
    this.levelCoins = 0;
  }

  addCoin(): void {
    this.coins += 1;
    this.levelCoins += 1;
    this.addScore(10);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Returns true when the player still has lives left. */
  loseLife(): boolean {
    this.lives = Math.max(0, this.lives - 1);
    bus.emit('lives:changed', { lives: this.lives });
    return this.lives > 0;
  }

  reset(): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.levelCoins = 0;
    this.currentLevelId = '';
    this.checkpoint = null;
  }

  setCheckpoint(checkpoint: CheckpointState): void {
    this.checkpoint = checkpoint;
  }

  clearCheckpoint(): void {
    this.checkpoint = null;
  }
}

export const gameState = new GameState();
