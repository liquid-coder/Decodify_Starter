import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ARCHIVE_TEX, createArchiveTextures } from '@/core/archiveTextures';
import { firewallPhase, type FirewallPhase, type FirewallTiming } from '@/utils/archiveRules';
import type { GameScene } from '@/scenes/GameScene';

export interface FirewallOptions extends FirewallTiming {
  /** Beam length in tiles. */
  length: number;
  /** Beam runs downward instead of to the right. */
  vertical: boolean;
}

const BEAM_THICKNESS = 8;
/** The lethal core is thinner than the drawn beam, so grazes feel fair. */
const HITBOX_THICKNESS = 6;

/**
 * Firewall: a laser beam between two emitter nodes that switches on and off
 * on a timer. It flickers before firing, and only kills while fully on.
 *
 * It checks overlap itself (level objects exist before the player does), and
 * burns enemies too, which makes it usable as a puzzle piece.
 */
export class Firewall extends Phaser.GameObjects.Container {
  private beam: Phaser.GameObjects.Rectangle;
  private glow: Phaser.GameObjects.Rectangle;
  private phase: FirewallPhase = 'off';
  private readonly hit: Phaser.Geom.Rectangle;

  constructor(
    private gameScene: GameScene,
    x: number,
    y: number,
    private options: FirewallOptions,
  ) {
    super(gameScene, 0, 0);
    createArchiveTextures(gameScene);
    gameScene.add.existing(this);
    this.setDepth(DEPTH.hazards);

    const tile = GAME.TILE_SIZE;
    const lengthPx = Math.max(2, options.length) * tile;
    // Start at the centre of the first tile, end at the centre of the last.
    const span = lengthPx - tile;
    const x2 = options.vertical ? x : x + span;
    const y2 = options.vertical ? y + span : y;
    const cx = (x + x2) / 2;
    const cy = (y + y2) / 2;
    const w = options.vertical ? BEAM_THICKNESS : span;
    const h = options.vertical ? span : BEAM_THICKNESS;

    this.glow = gameScene.add.rectangle(cx, cy, w + 10, h + 10, 0xff3355, 0.18);
    this.beam = gameScene.add.rectangle(cx, cy, w, h, 0xffb3c0, 1);
    const nodeA = gameScene.add.image(x, y, ARCHIVE_TEX.firewallNode);
    const nodeB = gameScene.add.image(x2, y2, ARCHIVE_TEX.firewallNode);
    this.add([this.glow, this.beam, nodeA, nodeB]);

    const hw = options.vertical ? HITBOX_THICKNESS : span;
    const hh = options.vertical ? span : HITBOX_THICKNESS;
    this.hit = new Phaser.Geom.Rectangle(cx - hw / 2, cy - hh / 2, hw, hh);

    this.applyPhase(firewallPhase(gameScene.time.now, options), true);
  }

  preUpdate(time: number): void {
    const phase = firewallPhase(time, this.options);
    if (phase !== this.phase) this.applyPhase(phase, false);

    if (phase === 'warn') {
      // Stuttering flicker: readable warning, not a smooth fade.
      this.beam.setAlpha(Math.floor(time / 70) % 2 === 0 ? 0.55 : 0.1);
      return;
    }
    if (phase !== 'on') return;

    this.glow.setAlpha(0.16 + 0.08 * Math.sin(time / 60));
    this.burnPlayer();
    this.burnEnemies();
  }

  /** True while the beam is lethal. Exposed for HUD or tests. */
  get lethal(): boolean {
    return this.phase === 'on';
  }

  private applyPhase(phase: FirewallPhase, initial: boolean): void {
    this.phase = phase;
    if (phase === 'on') {
      this.beam.setAlpha(1).setFillStyle(0xffb3c0);
      this.glow.setVisible(true);
      if (!initial) this.flashOn();
    } else if (phase === 'warn') {
      this.beam.setFillStyle(0xff3355);
      this.glow.setVisible(false);
    } else {
      this.beam.setAlpha(0.08).setFillStyle(0xff3355);
      this.glow.setVisible(false);
    }
  }

  private flashOn(): void {
    this.beam.setScale(this.options.vertical ? 1.8 : 1, this.options.vertical ? 1 : 1.8);
    this.scene.tweens.add({ targets: this.beam, scaleX: 1, scaleY: 1, duration: 120 });
  }

  private overlaps(body: Phaser.Physics.Arcade.Body): boolean {
    return (
      body.right > this.hit.left &&
      body.left < this.hit.right &&
      body.bottom > this.hit.top &&
      body.top < this.hit.bottom
    );
  }

  private burnPlayer(): void {
    const player = this.gameScene.player;
    if (!player?.body || !player.body.enable || player.body.checkCollision.none) return;
    if (this.overlaps(player.body)) this.gameScene.killPlayer('hazard');
  }

  private burnEnemies(): void {
    const enemies = this.gameScene.groups?.enemies;
    if (!enemies) return;
    for (const child of enemies.getChildren()) {
      const enemy = child as Phaser.Physics.Arcade.Sprite & { alive?: boolean; kill?: () => void };
      const body = enemy.body as Phaser.Physics.Arcade.Body | null;
      if (!body || enemy.alive === false || !enemy.kill) continue;
      if (this.overlaps(body)) enemy.kill();
    }
  }
}
