import Phaser from 'phaser';
import { runStats } from '@/ai/runStats';
import { sfx } from '@/audio/sfx';
import { CARD_LEVELS, CARD_TOTAL, cardNumber } from '@/data/cards';
import { createCardTexture } from '@/core/storyTextures';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { BIT_COLORS } from '@/core/bitTextures';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { getLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { formatTime, levelClock } from '@/systems/LevelClock';
import { save } from '@/systems/SaveManager';
import { TouchControls } from '@/ui/TouchControls';
import type { GameScene } from '@/scenes/GameScene';
import type { BitState, LevelDef } from '@/types';

interface PacketSlot {
  letter: string;
  box: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
  filled: boolean;
}

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * It listens to the event bus rather than reaching into GameScene. That keeps
 * the HUD replaceable: delete this file and the game still runs.
 *
 * Shows: coins, score, level name, Decode Packet slots, timer, deaths, lives,
 * the current Bit Flip state, and a glitch flash when bits flip.
 */
export class HudScene extends Phaser.Scene {
  private coinsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private deathsText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private bitPill?: Phaser.GameObjects.Container;
  private bitBox?: Phaser.GameObjects.Rectangle;
  private bitLabel?: Phaser.GameObjects.Text;
  private glitch!: Phaser.GameObjects.Graphics;
  private slots: PacketSlot[] = [];
  private touch?: TouchControls;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    const level = getLevel(this.levelId);
    this.slots = [];
    this.bitPill = undefined;
    sfx.attachToBus();

    this.add
      .rectangle(0, 0, GAME.WIDTH, 54, 0x0b1220, 0.55)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    this.add.image(30, 27, TEX.coin).setScrollFactor(0).setDepth(DEPTH.hud);

    this.coinsText = this.add
      .text(48, 27, '', { fontFamily: GAME.FONT, fontSize: '18px', color: '#ffe9a8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.scoreText = this.add
      .text(100, 27, '', { fontFamily: GAME.MONO, fontSize: '14px', color: '#dbe7ff' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.deathsText = this.add
      .text(230, 27, '', { fontFamily: GAME.MONO, fontSize: '13px', color: '#ff9fb0' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    const hasPackets = this.createPacketSlots(level);
    this.add
      .text(GAME.WIDTH / 2, hasPackets ? 6 : 16, level?.name ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '17px',
        color: '#ffffff',
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setShadow(0, 2, '#00000088', 3);

    this.timerText = this.add
      .text(GAME.WIDTH - 140, 27, '', { fontFamily: GAME.MONO, fontSize: '15px', color: '#e8f1ff' })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud);

    this.livesText = this.add
      .text(GAME.WIDTH - 62, 27, '', { fontFamily: GAME.FONT, fontSize: '20px', color: '#ff8ba5' })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .text(GAME.WIDTH - 24, 27, '❚❚', { fontFamily: GAME.MONO, fontSize: '16px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    this.muteText = this.add
      .text(GAME.WIDTH - 46, 27, '', { fontFamily: GAME.MONO, fontSize: '14px', color: '#9fb4cc' })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        sfx.toggleMute();
        this.refreshMute();
      });

    if (level && levelUsesBits(level)) this.createBitPill();
    if (cardNumber(this.levelId) > 0) this.createCardBadge();

    this.glitch = this.add.graphics().setDepth(DEPTH.hud - 2).setScrollFactor(0);

    this.toast = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 74, '', {
        fontFamily: GAME.FONT,
        fontSize: '16px',
        color: '#ffffff',
        backgroundColor: '#0b1220cc',
        padding: { x: 14, y: 8 },
        align: 'center',
        wordWrap: { width: 620 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    this.refreshStats();
    this.refreshMute();
    this.refreshTimer();

    this.unsubscribers.push(
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('toast', ({ text }) => this.showToast(text)),
      bus.on('packet:collected', ({ count }) => this.fillSlot(count - 1)),
      bus.on('packet:locked', () => this.flashNextSlot()),
      bus.on('card:collected', () => this.setCardBadge(true, true)),
      bus.on('bit:flipped', ({ state }) => this.onFlip(state)),
      bus.on('bit:blocked', () => this.onBlocked()),
      bus.on('level:complete', ({ levelId }) => this.onComplete(levelId)),
    );

    if (level?.hint) {
      this.time.delayedCall(400, () => this.showToast(level.hint ?? ''));
    }

    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      this.touch = new TouchControls(this, Boolean(level && levelUsesBits(level)));
    }

    this.events.once('shutdown', () => {
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
      this.touch?.destroy();
      this.touch = undefined;
    });
  }

  override update(_time: number, delta: number): void {
    const game = this.scene.get(SCENES.GAME);
    if (this.scene.isActive(SCENES.GAME) && !this.scene.isPaused(SCENES.GAME) && game) {
      levelClock.tick(this.levelId, delta);
    }
    this.refreshTimer();
  }

  /* ------------------------------------------------------------- packets */

  private createPacketSlots(level?: LevelDef): boolean {
    const letters = (level?.objects ?? [])
      .filter((o) => o.type === 'pickup.packet')
      .map((o) => String(o.letter ?? '?').toUpperCase().slice(0, 1));
    if (letters.length === 0) return false;

    const size = 15;
    const gap = 4;
    const total = letters.length * size + (letters.length - 1) * gap;
    letters.forEach((letter, i) => {
      const x = GAME.WIDTH / 2 - total / 2 + size / 2 + i * (size + gap);
      const box = this.add
        .rectangle(x, 38, size, size, 0x0a1024, 0.9)
        .setStrokeStyle(1, 0x34d1ff, 0.5)
        .setDepth(DEPTH.hud);
      const text = this.add
        .text(x, 38, letter, { fontFamily: GAME.MONO, fontSize: '11px', color: '#34d1ff' })
        .setOrigin(0.5)
        .setDepth(DEPTH.hud)
        .setAlpha(0.25);
      this.slots.push({ letter, box, text, filled: false });
    });
    this.markNextSlot();
    return true;
  }

  /** Packets decode in order: outline the slot for the letter to find next. */
  private markNextSlot(): void {
    const next = this.slots.find((s) => !s.filled);
    if (!next) return;
    next.box.setStrokeStyle(2, 0xffffff, 0.9);
    next.text.setAlpha(0.9);
  }

  /** A packet was touched out of order: shake the slot the player still needs. */
  private flashNextSlot(): void {
    const next = this.slots.find((s) => !s.filled);
    if (!next) return;
    next.box.setStrokeStyle(2, 0xff4fd8, 1);
    this.tweens.add({
      targets: [next.box, next.text],
      x: next.box.x + 3,
      duration: 50,
      yoyo: true,
      repeat: 3,
      onComplete: () => {
        if (!next.filled) next.box.setStrokeStyle(2, 0xffffff, 0.9);
      },
    });
  }

  private fillSlot(index: number): void {
    const slot = this.slots[index] ?? this.slots.find((s) => !s.filled);
    if (!slot || slot.filled) return;
    slot.filled = true;
    slot.box.setFillStyle(0x34d1ff, 1).setStrokeStyle(1, 0xffffff, 0.9);
    slot.text.setColor('#0a1024').setAlpha(1);
    this.tweens.add({ targets: [slot.box, slot.text], scale: 1.6, duration: 110, yoyo: true });
    this.markNextSlot();

    if (this.slots.every((s) => s.filled)) {
      // Whole word recovered: ripple across the slots.
      this.slots.forEach((s, i) => {
        this.tweens.add({ targets: [s.box, s.text], y: 32, duration: 120, yoyo: true, delay: i * 60 });
      });
    }
  }

  /* ------------------------------------------------------------ bit flip */

  /* --------------------------------------------------------- cipher card */

  private cardIcon?: Phaser.GameObjects.Image;
  private cardText?: Phaser.GameObjects.Text;

  /** Right side, under the lives: is this level's Cipher Card found yet? */
  private createCardBadge(): void {
    this.cardIcon = this.add.image(GAME.WIDTH - 86, 62, createCardTexture(this)).setDepth(DEPTH.hud);
    this.cardText = this.add
      .text(GAME.WIDTH - 74, 62, '', { fontFamily: GAME.MONO, fontSize: '11px', color: '#9fb4cc' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    this.setCardBadge(save.hasCard(this.levelId), false);
  }

  private setCardBadge(found: boolean, animate: boolean): void {
    if (!this.cardIcon || !this.cardText) return;
    this.cardIcon.setAlpha(found ? 1 : 0.3).setTint(found ? 0xffffff : 0x8a97b4);
    this.cardText
      .setText(found ? `CARD ${save.cardCount(CARD_LEVELS)}/${CARD_TOTAL}` : 'CARD ?')
      .setColor(found ? '#ffd166' : '#9fb4cc');
    if (animate) this.tweens.add({ targets: this.cardIcon, scale: 2, duration: 160, yoyo: true, repeat: 1 });
  }

  private createBitPill(): void {
    this.bitBox = this.add.rectangle(0, 0, 58, 22, BIT_COLORS[0].hex, 1).setStrokeStyle(2, 0xffffff, 0.6);
    this.bitLabel = this.add
      .text(0, 0, 'BIT 0', { fontFamily: GAME.MONO, fontSize: '12px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);
    const hint = this.add
      .text(36, 0, 'X', { fontFamily: GAME.MONO, fontSize: '10px', color: '#9fb4cc' })
      .setOrigin(0, 0.5);
    this.bitPill = this.add.container(44, 72, [this.bitBox, this.bitLabel, hint]).setDepth(DEPTH.hud);

    const game = this.scene.get(SCENES.GAME) as GameScene | undefined;
    this.setBit(game?.level?.bitState ?? 0);
  }

  private setBit(state: BitState): void {
    if (!this.bitBox || !this.bitLabel) return;
    this.bitBox.setFillStyle(BIT_COLORS[state].hex, 1);
    this.bitLabel.setText(`BIT ${state}`);
  }

  private onFlip(state: BitState): void {
    this.setBit(state);
    if (this.bitPill) this.tweens.add({ targets: this.bitPill, scale: 1.25, duration: 70, yoyo: true });
    this.flashGlitch(BIT_COLORS[state].hex);
  }

  private onBlocked(): void {
    if (!this.bitPill) return;
    this.tweens.killTweensOf(this.bitPill);
    this.bitPill.setX(44);
    this.tweens.add({ targets: this.bitPill, x: 50, duration: 40, yoyo: true, repeat: 2 });
    this.bitBox?.setStrokeStyle(2, 0xff3355, 1);
    this.time.delayedCall(260, () => this.bitBox?.setStrokeStyle(2, 0xffffff, 0.6));
  }

  /** A few horizontal "scanline tears" in the flip colour, gone in ~150 ms. */
  private flashGlitch(color: number): void {
    const g = this.glitch;
    g.clear();
    g.fillStyle(color, 0.08);
    g.fillRect(0, 0, GAME.WIDTH, GAME.HEIGHT);
    for (let i = 0; i < 6; i++) {
      const y = Math.floor(Math.random() * GAME.HEIGHT);
      const h = 2 + Math.floor(Math.random() * 6);
      const x = Math.floor(Math.random() * 120) - 60;
      g.fillStyle(color, 0.22);
      g.fillRect(x, y, GAME.WIDTH, h);
    }
    g.setAlpha(1);
    this.tweens.killTweensOf(g);
    this.tweens.add({ targets: g, alpha: 0, duration: 150, onComplete: () => g.clear() });
  }

  /* --------------------------------------------------------------- stats */

  private onComplete(levelId: string): void {
    const ms = levelClock.stop();
    levelClock.lastClear = {
      levelId,
      ms,
      newBest: save.recordTime(levelId, ms),
      packets: this.slots.filter((slot) => slot.filled).length,
      packetTotal: this.slots.length,
    };
    this.refreshTimer();
  }

  private refreshTimer(): void {
    if (!this.timerText) return;
    this.timerText.setText(formatTime(levelClock.levelId === this.levelId ? levelClock.elapsedMs : 0));
    const deaths = runStats.snapshot().levelId === this.levelId ? runStats.snapshot().deaths : 0;
    this.deathsText?.setText(deaths > 0 ? `✖ ${deaths}` : '');
  }

  private refreshStats(): void {
    this.coinsText.setText(`${gameState.coins}`);
    this.scoreText.setText(`SCORE ${gameState.score}`);
    const filled = '♥'.repeat(gameState.lives);
    const empty = '♡'.repeat(Math.max(0, 3 - gameState.lives));
    this.livesText.setText(filled + empty);
  }

  private refreshMute(): void {
    this.muteText.setText(sfx.muted ? '×' : '♪').setColor(sfx.muted ? '#5d6b80' : '#9fb4cc');
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    if (!text) {
      this.toast.setAlpha(0);
      return;
    }
    this.toast.setText(text).setAlpha(0);

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.time.delayedCall(4200, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 400 });
        });
      },
    });
  }

  private pauseGame(): void {
    if (this.scene.isPaused(SCENES.GAME)) return;
    this.scene.pause(SCENES.GAME);
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelId });
  }
}

/** Does this level's map contain any Bit Flip blocks? */
function levelUsesBits(level: LevelDef): boolean {
  const bitChars = Object.entries(level.legend)
    .filter(([, kind]) => kind === 'bit0' || kind === 'bit1')
    .map(([char]) => char);
  return bitChars.length > 0 && level.map.some((row) => bitChars.some((c) => row.includes(c)));
}
