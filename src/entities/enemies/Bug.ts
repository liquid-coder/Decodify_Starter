import { GAME } from '@/config/game';
import { ARCHIVE_TEX, archiveTexture } from '@/core/archiveTextures';
import { Enemy } from '@/entities/Enemy';
import { pickBlinkTarget } from '@/utils/archiveRules';
import type { GameScene } from '@/scenes/GameScene';

type BugMode = 'crawl' | 'charge' | 'cooldown';

const CHARGE_MS = 520;
const COOLDOWN_MS = 2200;
const BLINK_DISTANCE = 3 * GAME.TILE_SIZE;
/** Never land closer than this to the player. */
const MIN_GAP = 52;

/**
 * Bug: a corrupted crawler. It patrols like a Walker, but when the player
 * comes within `range` tiles on roughly the same height it freezes, glitches
 * for half a second (the tell), then blinks up to 3 tiles toward them.
 *
 * Fairness: it never lands on or right next to the player, never lands in a
 * wall or over a pit, and is stompable at any time (also while charging).
 */
export class Bug extends Enemy {
  private dir = -1;
  private mode: BugMode = 'crawl';
  private stateUntil = 0;
  private readonly rangePx: number;

  constructor(scene: GameScene, x: number, y: number, rangeTiles = 5) {
    super(scene, x, y, archiveTexture(scene, ARCHIVE_TEX.bug), 0);
    this.body.setSize(22, 22);
    this.body.setOffset(5, 9);
    this.speed = 48;
    this.points = 200;
    this.rangePx = Math.max(1, rangeTiles) * GAME.TILE_SIZE;
    this.play('bug-crawl');
    scene.groups.enemies.add(this);
  }

  protected tick(time: number): void {
    const scene = this.scene as GameScene;

    if (this.mode === 'charge') {
      this.setVelocityX(0);
      // Jitter sideways a pixel and flash: "about to glitch".
      this.setTint(Math.floor(time / 60) % 2 === 0 ? 0xff4fd8 : 0x34d1ff);
      if (time >= this.stateUntil) this.blink(scene, time);
      return;
    }

    if (this.mode === 'cooldown' && time >= this.stateUntil) this.mode = 'crawl';

    this.patrol(scene);

    if (this.mode === 'crawl' && this.playerInRange(scene)) {
      this.mode = 'charge';
      this.stateUntil = time + CHARGE_MS;
      this.anims.pause();
    }
  }

  private patrol(scene: GameScene): void {
    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    const level = scene.level;
    if (level && this.body.blocked.down) {
      const aheadX = this.x + this.dir * (this.body.halfWidth + 4);
      if (!level.isSolidAt(aheadX, this.body.bottom + 4)) this.dir *= -1;
    }
    this.setVelocityX(this.dir * this.speed);
    this.setFlipX(this.dir > 0);
  }

  private playerInRange(scene: GameScene): boolean {
    const player = scene.player;
    if (!player?.body || player.body.checkCollision.none) return false;
    const dx = Math.abs(player.x - this.x);
    const dy = Math.abs(player.y - this.y);
    return dx <= this.rangePx && dx > MIN_GAP && dy < GAME.TILE_SIZE * 1.5;
  }

  private blink(scene: GameScene, time: number): void {
    this.clearTint();
    this.anims.resume();
    this.mode = 'cooldown';
    this.stateUntil = time + COOLDOWN_MS;

    const level = scene.level;
    const player = scene.player;
    if (!level || !player) return;

    const footY = this.body.bottom + 4;
    const midY = this.y;
    const target = pickBlinkTarget(this.x, player.x, BLINK_DISTANCE, MIN_GAP, (x) => {
      // Floor under the landing spot, and no wall at body height.
      return level.isSolidAt(x, footY) && !level.isSolidAt(x, midY);
    });
    if (target === null) return;

    // Afterimage where it was, then pop in at the target.
    const ghost = scene.add.image(this.x, this.y, ARCHIVE_TEX.bug, 0).setAlpha(0.6).setTint(0xff4fd8);
    ghost.setFlipX(this.flipX).setDepth(this.depth - 1);
    scene.tweens.add({ targets: ghost, alpha: 0, scaleX: 1.6, duration: 260, onComplete: () => ghost.destroy() });

    this.dir = target > this.x ? 1 : -1;
    this.body.reset(target, this.y);
    this.setScale(1.4, 0.6);
    scene.tweens.add({ targets: this, scaleX: 1, scaleY: 1, duration: 140, ease: 'Back.Out' });
  }
}
