import Phaser from 'phaser';
import { GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { WORLDS, type World } from '@/levels/worlds';
import { sfx } from '@/audio/sfx';
import { music } from '@/audio/music';
import { save } from '@/systems/SaveManager';
import { gameState } from '@/systems/GameState';
import { formatTime, levelClock } from '@/systems/LevelClock';
import { onMenuKeys } from '@/ui/menuKeys';
import { drawVaultBlueprint } from '@/ui/VaultBlueprint';
import { CARD_LEVELS, CARD_TOTAL, cardNumber } from '@/data/cards';
import { createCardTexture } from '@/core/storyTextures';
import type { LevelDef } from '@/types';

interface Card {
  level: LevelDef;
  container: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Rectangle;
  locked: boolean;
  world: number;
}

/** Vertical space the world rows may use, between the title and the footer. */
const ROWS_TOP = 118;
const ROWS_BOTTOM = GAME.HEIGHT - 52;

/**
 * Level select. Shows every level in the world, greys out locked ones, and
 * starts the chosen level. Progression is read from the save file.
 */
export class LevelSelectScene extends Phaser.Scene {
  private cards: Card[] = [];
  private selected = 0;

  constructor() {
    super(SCENES.LEVEL_SELECT);
  }

  create(): void {
    music.play('title');
    this.cards = [];
    const theme = resolveTheme('archive');
    createBackground(this, theme, GAME.WIDTH);

    this.add
      .text(GAME.WIDTH / 2, 48, 'Choose a Level', {
        fontFamily: GAME.FONT,
        fontSize: '38px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1b2430',
        strokeThickness: 8,
      })
      .setOrigin(0.5);

    this.add
      .text(GAME.WIDTH / 2, 88, 'Beat a level to unlock the next one', {
        fontFamily: GAME.FONT,
        fontSize: '16px',
        color: '#e6f0ff',
      })
      .setOrigin(0.5);

    // Rows share the space between title and footer, so any number of worlds
    // fits on screen (the starter's fixed 210 px rows pushed World 2 off it).
    const rowHeight = (ROWS_BOTTOM - ROWS_TOP) / Math.max(1, WORLDS.length);
    const cardHeight = Math.min(150, rowHeight - 34);
    WORLDS.forEach((world, worldIndex) => {
      const rowTop = ROWS_TOP + worldIndex * rowHeight;
      this.add
        .text(GAME.WIDTH / 2, rowTop + 8, world.name.toUpperCase(), {
          fontFamily: GAME.MONO,
          fontSize: '13px',
          color: worldIndex === 0 ? '#ffe9a8' : '#7fe6ff',
        })
        .setOrigin(0.5);

      world.levels.forEach((level, localIndex) => {
        this.createCard(world, worldIndex, level, localIndex, rowTop + 22 + cardHeight / 2, cardHeight);
      });
    });

    this.createVaultPanel();

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 34,
        '← → ↑ ↓  select      ENTER  play      1-9  quick play      U  unlock all      ESC  back',
        { fontFamily: GAME.MONO, fontSize: '13px', color: '#dbe7ff' },
      )
      .setOrigin(0.5);

    this.select(0);

    // Arrows / WASD / Space go through onMenuKeys: Phaser never sees them
    // because InputManager default-prevents them (a starter bug).
    onMenuKeys(this, {
      left: () => this.move(-1),
      right: () => this.move(1),
      up: () => this.moveWorld(-1),
      down: () => this.moveWorld(1),
      confirm: () => this.startSelected(),
    });
    this.input.keyboard?.on('keydown-ENTER', () => this.startSelected());
    this.input.keyboard?.on('keydown-U', () => {
      save.unlockAll(WORLDS.flatMap((w) => w.levels.map((l) => l.id)));
      sfx.play('confirm');
      this.scene.restart();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start(SCENES.TITLE));
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      const match = /^Digit([1-9])$/.exec(event.code);
      if (!match) return;
      const index = Number(match[1]) - 1;
      if (index < this.cards.length) {
        this.select(index);
        this.startSelected();
      }
    });
  }

  private createCard(
    world: World,
    worldIndex: number,
    level: LevelDef,
    localIndex: number,
    y: number,
    height: number,
  ): void {
    const unlocked = save.isUnlocked(level.id);
    const gap = 28;
    const width = Math.min(230, (GAME.WIDTH - 80 - (world.levels.length - 1) * gap) / world.levels.length);
    const total = world.levels.length * width + (world.levels.length - 1) * gap;
    const x = GAME.WIDTH / 2 - total / 2 + width / 2 + localIndex * (width + gap);

    const frame = this.add.rectangle(0, 0, width, height, 0x16202e, 0.92).setOrigin(0.5);
    frame.setStrokeStyle(2, 0xffffff, 0.2);

    const number = this.add
      .text(0, -height / 2 + 8, level.id, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#9fb4cc',
      })
      .setOrigin(0.5, 0);

    const name = this.add
      .text(0, -height * 0.14, level.name, {
        fontFamily: GAME.FONT,
        fontSize: '21px',
        color: unlocked ? '#ffffff' : '#7d8ea6',
        align: 'center',
        wordWrap: { width: width - 30 },
      })
      .setOrigin(0.5);

    const best = save.bestFor(level.id);
    const time = save.bestTime(level.id);
    const statsLine = best
      ? `${best.score} pts${time !== undefined ? `  ·  ${formatTime(time)}` : ''}`
      : 'not played yet';
    const stats = this.add
      .text(0, height * 0.16, statsLine, {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#b9c9dd',
        align: 'center',
      })
      .setOrigin(0.5);

    const badge = this.add
      .text(0, height / 2 - 18, unlocked ? 'PLAY' : 'LOCKED', {
        fontFamily: GAME.FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: unlocked ? '#7ef2d0' : '#c98a8a',
      })
      .setOrigin(0.5);

    const parts: Phaser.GameObjects.GameObject[] = [frame, number, name, stats, badge];
    if (cardNumber(level.id) > 0) {
      // Cipher Card status: gold when found, a faint outline when still hidden.
      const has = save.hasCard(level.id);
      const icon = this.add
        .image(width / 2 - 18, -height / 2 + 20, createCardTexture(this))
        .setScale(1.25)
        .setAlpha(has ? 1 : 0.22);
      if (!has) icon.setTint(0x8a97b4);
      parts.push(icon);
    }

    const container = this.add.container(x, y, parts);
    container.setSize(width, height);
    container.setInteractive({ useHandCursor: true });

    const cardIndex = this.cards.length;
    container.on('pointerover', () => this.select(cardIndex));
    container.on('pointerdown', () => {
      this.select(cardIndex);
      this.startSelected();
    });

    this.cards.push({ level, container, frame, locked: !unlocked, world: worldIndex });
  }

  /** Top-right: Cipher Card count and the Vault blueprint they reveal. */
  private createVaultPanel(): void {
    const owned = CARD_LEVELS.map((id) => save.hasCard(id));
    const count = owned.filter(Boolean).length;
    const w = 156;
    const h = 62;
    const x = GAME.WIDTH - w - 18;
    this.add
      .text(x + w / 2, 14, `VAULT  ${count}/${CARD_TOTAL} CIPHER CARDS`, {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        color: count === CARD_TOTAL ? '#ffd166' : '#9fb4cc',
      })
      .setOrigin(0.5, 0);
    drawVaultBlueprint(this, x, 32, w, h, owned);
  }

  private select(index: number): void {
    if (this.cards.length === 0) return;
    this.selected = (index + this.cards.length) % this.cards.length;
    this.cards.forEach((card, i) => {
      const active = i === this.selected;
      card.frame.setStrokeStyle(active ? 3 : 2, active ? 0xffd166 : 0xffffff, active ? 0.95 : 0.2);
      card.frame.setFillStyle(active ? 0x1f2d40 : 0x16202e, 0.94);
    });
  }

  private move(delta: number): void {
    this.select(this.selected + delta);
    sfx.play('select');
  }

  /** Jump to the same column in the previous/next world row. */
  private moveWorld(delta: number): void {
    const current = this.cards[this.selected];
    if (!current) return;
    const targetWorld = current.world + delta;
    const row = this.cards.filter((c) => c.world === targetWorld);
    if (row.length === 0) return;
    const column = this.cards.filter((c) => c.world === current.world).indexOf(current);
    this.select(this.cards.indexOf(row[Math.min(column, row.length - 1)]));
    sfx.play('select');
  }

  private startSelected(): void {
    const card = this.cards[this.selected];
    if (!card) return;

    if (card.locked) {
      this.cameras.main.shake(120, 0.004);
      sfx.play('deny');
      return;
    }

    sfx.play('confirm');
    gameState.startRun(card.level.id);
    levelClock.reset(card.level.id);
    this.scene.start(SCENES.GAME, { levelId: card.level.id });
  }
}
