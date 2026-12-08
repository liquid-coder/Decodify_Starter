import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { runStats } from '@/ai/runStats';
import { sfx } from '@/audio/sfx';
import { bus } from '@/core/EventBus';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { formatTime, levelClock } from '@/systems/LevelClock';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';
import type { RunResult } from '@/types';

/** End-of-level / game-over screen. */
export class ResultScene extends Phaser.Scene {
  private result!: RunResult;

  constructor() {
    super(SCENES.RESULT);
  }

  create(data: RunResult): void {
    this.result = data;
    const complete = data.outcome === 'complete';
    const level = getLevel(data.levelId);
    const next = nextLevel(data.levelId);
    const best = save.bestFor(data.levelId);

    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, complete ? 0x10251c : 0x26141a, 0.92)
      .setOrigin(0)
      .setDepth(DEPTH.background);

    this.add
      .text(GAME.WIDTH / 2, 118, complete ? 'LEVEL COMPLETE' : 'GAME OVER', {
        fontFamily: GAME.FONT,
        fontSize: '54px',
        fontStyle: 'bold',
        color: complete ? '#b7f0c8' : '#ffb4b4',
        stroke: '#0b1220',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.add
      .text(GAME.WIDTH / 2, 172, level?.name ?? data.levelId, {
        fontFamily: GAME.FONT,
        fontSize: '20px',
        color: '#eaf3ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    // Run stats. The clear record is written by the HUD when the level ends.
    const clear = levelClock.lastClear?.levelId === data.levelId ? levelClock.lastClear : null;
    const stats = runStats.snapshot();
    const deaths = stats.levelId === data.levelId ? stats.deaths : 0;
    const pad = (label: string) => label.padEnd(18, ' ');
    const lines: string[] = [];
    if (complete && clear) lines.push(`${pad('Time')}${formatTime(clear.ms)}`);
    if (complete && clear && clear.packetTotal > 0) {
      lines.push(`${pad('Decode packets')}${clear.packets} / ${clear.packetTotal}`);
    }
    lines.push(`${pad('Coins')}${data.coins}`, `${pad('Score')}${data.score}`);
    if (complete) lines.push(`${pad('Deaths')}${deaths}`, `${pad('Lives left')}${data.lives}`);
    sfx.play(complete ? 'complete' : 'gameover');

    this.add
      .text(GAME.WIDTH / 2, 206, lines.join('\n'), {
        fontFamily: GAME.MONO,
        fontSize: '17px',
        color: '#dbe7ff',
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.overlay);

    if (complete && clear?.newBest) {
      const banner = this.add
        .text(GAME.WIDTH / 2, 196, 'NEW BEST TIME!', {
          fontFamily: GAME.FONT,
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffd166',
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.overlay);
      this.tweens.add({ targets: banner, scale: 1.12, duration: 380, yoyo: true, repeat: -1 });
    }

    if (complete && best) {
      const bestTime = save.bestTime(data.levelId);
      this.add
        .text(
          GAME.WIDTH / 2,
          352,
          `best   ${best.score} pts${bestTime !== undefined ? `  ·  ${formatTime(bestTime)}` : ''}`,
          {
            fontFamily: GAME.MONO,
            fontSize: '13px',
            color: '#9fb4cc',
          },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    if (complete && next) {
      new Button(this, GAME.WIDTH / 2, 408, `Next: ${next.name}`, {
        primary: true,
        onClick: () => this.startNext(next.id),
      });
      new Button(this, GAME.WIDTH / 2, 464, 'Retry this level', { onClick: () => this.retry() });
    } else {
      new Button(this, GAME.WIDTH / 2, 408, complete ? 'Back to level select' : 'Try again', {
        primary: !complete,
        onClick: () => (complete ? this.toSelect() : this.retry()),
      });
      new Button(this, GAME.WIDTH / 2, 464, 'Level select', { onClick: () => this.toSelect() });
    }

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 26,
        complete && next
          ? 'ENTER  next      R  retry      ESC  level select'
          : 'ENTER / ESC  level select      R  retry',
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6e8' },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.input.keyboard?.on('keydown-ENTER', () => {
      if (complete && next) this.startNext(next.id);
      else this.toSelect();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.toSelect());
    this.input.keyboard?.on('keydown-R', () => this.retry());
  }

  private startNext(levelId: string): void {
    gameState.startLevel(levelId);
    levelClock.reset(levelId);
    this.scene.start(SCENES.GAME, { levelId });
  }

  private retry(): void {
    gameState.startRun(this.result.levelId);
    levelClock.reset(this.result.levelId);
    this.scene.start(SCENES.GAME, { levelId: this.result.levelId });
  }

  private toSelect(): void {
    bus.emit('toast', { text: '' });
    gameState.reset();
    this.scene.start(SCENES.LEVEL_SELECT);
  }
}
