import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { bus } from '@/core/EventBus';
import { createCardTexture } from '@/core/storyTextures';
import { CARD_LEVELS, CARD_TOTAL, cardNumber } from '@/data/cards';
import { gameState } from '@/systems/GameState';
import { save } from '@/systems/SaveManager';
import type { GameScene } from '@/scenes/GameScene';

const CARD_SCALE = 2;

/**
 * Cipher Card: the level's hidden keycard. Found cards are saved at once,
 * so a death afterwards does not lose them. A card you already own shows
 * as a faint outline so you know this level's card is done.
 *
 * Checks overlap itself (like Checkpoint), since level objects are spawned
 * before the player exists.
 */
export class CipherCard extends Phaser.GameObjects.Sprite {
  private readonly levelId: string;
  private owned: boolean;
  private label: Phaser.GameObjects.Text;
  private glow: Phaser.GameObjects.Arc;

  constructor(
    private gameScene: GameScene,
    x: number,
    y: number,
  ) {
    super(gameScene, x, y, createCardTexture(gameScene));
    this.levelId = gameState.currentLevelId;
    this.owned = save.hasCard(this.levelId);

    this.setScale(CARD_SCALE).setDepth(DEPTH.items + 1);
    gameScene.add.existing(this);

    this.glow = gameScene.add.circle(x, y, 22, 0xf2b630, 0.18).setDepth(DEPTH.items);
    this.label = gameScene.add
      .text(x, y - 30, this.owned ? 'OWNED' : `CARD ${cardNumber(this.levelId)}`, {
        fontFamily: GAME.MONO,
        fontSize: '10px',
        color: this.owned ? '#8a97b4' : '#ffd166',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.items + 1);

    if (this.owned) {
      this.setAlpha(0.3);
      this.glow.setVisible(false);
    } else {
      // Float, sway and pulse so a hidden card catches the eye once seen.
      gameScene.tweens.add({ targets: [this, this.label], y: '-=5', duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      gameScene.tweens.add({ targets: this, angle: { from: -8, to: 8 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      gameScene.tweens.add({ targets: this.glow, scale: 1.4, alpha: 0.05, duration: 900, yoyo: true, repeat: -1 });
    }

    this.once('destroy', () => {
      this.label.destroy();
      this.glow.destroy();
    });
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (this.owned) return;
    const b = this.gameScene.player?.body;
    if (!b) return;
    const half = 14;
    if (b.right > this.x - half && b.left < this.x + half && b.bottom > this.y - half - 4 && b.top < this.y + half + 4) {
      this.collect();
    }
  }

  private collect(): void {
    this.owned = true;
    save.addCard(this.levelId);
    const count = save.cardCount(CARD_LEVELS);
    bus.emit('card:collected', { levelId: this.levelId, count, total: CARD_TOTAL });
    bus.emit('toast', {
      text:
        count === CARD_TOTAL
          ? `ALL ${CARD_TOTAL} CIPHER CARDS! The Vault can be opened.`
          : `CIPHER CARD ${cardNumber(this.levelId)} SECURED  (${count}/${CARD_TOTAL})`,
    });

    this.scene.tweens.killTweensOf([this, this.label, this.glow]);
    this.gameScene.cameras.main.flash(160, 255, 220, 120);
    this.label.setText('SECURED');
    this.scene.tweens.add({
      targets: this,
      y: this.y - 50,
      scale: CARD_SCALE * 1.8,
      angle: 360,
      alpha: 0,
      duration: 650,
      ease: 'Cubic.Out',
      onComplete: () => this.destroy(),
    });
    this.scene.tweens.add({ targets: [this.label, this.glow], alpha: 0, duration: 650 });
  }
}
