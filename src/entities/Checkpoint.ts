import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ARCHIVE_TEX, archiveTexture } from '@/core/archiveTextures';
import { gameState } from '@/systems/GameState';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Archive terminal checkpoint. Touch it and it becomes your respawn point
 * (with the Bit Flip state you had at that moment) until you leave or press R.
 *
 * It checks overlap itself, because level objects are spawned before the
 * player exists, so a collider could not be registered at construction time.
 */
export class Checkpoint extends Phaser.GameObjects.Sprite {
  /** Where the player respawns: the floor of the tile it stands on. */
  private readonly spawnX: number;
  private readonly spawnY: number;
  private active_ = false;
  private label: Phaser.GameObjects.Text;

  constructor(
    private gameScene: GameScene,
    x: number,
    y: number,
  ) {
    // Bottom-anchored so the terminal stands on the tile below.
    super(gameScene, x, y + GAME.TILE_SIZE / 2, archiveTexture(gameScene, ARCHIVE_TEX.checkpoint), 0);
    this.setOrigin(0.5, 1).setDepth(DEPTH.items);
    gameScene.add.existing(this);

    this.spawnX = x;
    this.spawnY = y;

    this.label = gameScene.add
      .text(x, y - 40, 'SAVED', {
        fontFamily: GAME.MONO,
        fontSize: '10px',
        color: '#2fe39a',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.items + 1)
      .setAlpha(0);

    // Respawned at this terminal? Show it lit without replaying the effect.
    const saved = gameState.checkpoint;
    if (saved && saved.x === x && saved.y === y && saved.levelId === gameState.currentLevelId) {
      this.light(false);
    }

    this.once('destroy', () => this.label.destroy());
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (this.active_) return;
    const player = this.gameScene.player;
    if (!player?.body) return;

    const b = player.body;
    const left = this.x - 12;
    const right = this.x + 12;
    const top = this.y - 44;
    if (b.right > left && b.left < right && b.bottom > top && b.top < this.y) {
      if (this.gameScene.reachCheckpoint(this.spawnX, this.spawnY)) this.light(true);
    }
  }

  private light(celebrate: boolean): void {
    this.active_ = true;
    this.setFrame(1);
    if (!celebrate) return;

    this.label.setAlpha(1).setY(this.y - 52);
    this.scene.tweens.add({ targets: this.label, y: this.y - 64, alpha: 0, duration: 900, delay: 300 });
    this.scene.tweens.add({ targets: this, scaleX: 1.15, scaleY: 0.9, duration: 90, yoyo: true });
    // A ring expanding from the screen, instead of a full-screen flash.
    const ring = this.scene.add
      .circle(this.x, this.y - 24, 10)
      .setStrokeStyle(3, 0x2fe39a, 1)
      .setDepth(DEPTH.effects);
    this.scene.tweens.add({
      targets: ring,
      scale: 5,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    });
  }
}
