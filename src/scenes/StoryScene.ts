import Phaser from 'phaser';
import { music, type TrackName } from '@/audio/music';
import { sfx } from '@/audio/sfx';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { createStoryTextures, PORTRAIT_SIZE, portraitKey } from '@/core/storyTextures';
import { markStorySeen, SPEAKERS, type StoryChapter, type StoryLine } from '@/data/story';
import { storyVoice, voiceSpeaker, type StoryContext, type VoiceLine } from '@/ai/storyVoice';
import { input } from '@/systems/InputManager';
import type { RunResult } from '@/types';
import { onMenuKeys } from '@/ui/menuKeys';
import { drawVaultBlueprint } from '@/ui/VaultBlueprint';

export interface StorySceneData {
  chapter: StoryChapter;
  /** Id stored as "seen" when the chapter ends ('2-1', 'ending', ...). Omit to replay every time. */
  storyId?: string;
  /**
   * 'intro' runs over the frozen level and resumes it.
   * 'ending' runs full screen and then shows the result screen.
   */
  mode: 'intro' | 'ending';
  result?: RunResult;
  /** Track to return to when an intro ends. */
  resumeTrack?: TrackName;
  /** Music for this chapter (defaults: 'story' for intros, 'ending' for endings). */
  track?: TrackName;
  /** Ending only: which Cipher Cards are owned, drawn as the Vault blueprint. */
  blueprint?: boolean[];
  /** Journey facts for one personalised line (AI when online, fallback otherwise). */
  personal?: StoryContext;
}

/** Milliseconds per typed character. */
const TYPE_MS = 24;
const PORTRAIT_SCALE = 6;

const BOX = { x: 80, y: GAME.HEIGHT - 186, w: GAME.WIDTH - 160, h: 136 };

/**
 * Story overlay: a pixel narrator in a dialogue box, typing one line at a
 * time. SPACE / ENTER / click finishes the line or goes to the next one;
 * ESC skips the whole chapter.
 */
export class StoryScene extends Phaser.Scene {
  private story!: StorySceneData;
  private index = 0;
  private typed = 0;
  private typing = false;
  private typeTimer?: Phaser.Time.TimerEvent;
  private done = false;

  private boxFrame!: Phaser.GameObjects.Rectangle;
  private portraitFrame!: Phaser.GameObjects.Rectangle;
  private portrait!: Phaser.GameObjects.Image;
  private nameTag!: Phaser.GameObjects.Text;
  private body!: Phaser.GameObjects.Text;
  private more!: Phaser.GameObjects.Text;
  private counter!: Phaser.GameObjects.Text;
  private sourceTag!: Phaser.GameObjects.Text;

  /** The chapter's lines, plus the personal line slot when there is one. */
  private lines: StoryLine[] = [];
  /** Index of the personal (AI or fallback) line, or -1. */
  private voiceIndex = -1;
  private voice: VoiceLine | null = null;
  /** Bumped per scene run, so a late reply never lands in a later scene. */
  private voiceToken = 0;

  constructor() {
    super(SCENES.STORY);
  }

  create(data: StorySceneData): void {
    this.story = data;
    this.index = 0;
    this.done = false;
    this.setupVoice(data);
    createStoryTextures(this);
    music.play(data.track ?? (data.mode === 'ending' ? 'ending' : 'story'));
    input.clearTransient();

    if (data.mode === 'intro') {
      // Stop the level's camera fade-in first, or the frozen level stays black.
      this.scene.get(SCENES.GAME).cameras.main.resetFX();
      this.scene.pause(SCENES.GAME);
    }

    this.drawBackdrop();
    this.drawHeading();
    if (data.blueprint) drawVaultBlueprint(this, GAME.WIDTH / 2 - 120, 176, 240, 92, data.blueprint).setDepth(DEPTH.overlay);
    this.drawBox();

    onMenuKeys(this, { confirm: () => this.advance() });
    this.input.keyboard?.on('keydown-ENTER', () => this.advance());
    this.input.keyboard?.on('keydown-ESC', () => this.finish());

    this.showLine();
  }

  /**
   * Reserve a slot for the personal line: last in a chapter, second to last
   * in an ending. The model request starts now; when the slot is reached,
   * whatever is ready plays (the AI line, or the fallback straight away).
   */
  private setupVoice(data: StorySceneData): void {
    this.lines = [...data.chapter.lines];
    this.voiceIndex = -1;
    this.voice = null;
    const ctx = data.personal;
    if (!ctx) return;

    this.voiceIndex = data.mode === 'ending' ? Math.max(0, this.lines.length - 1) : this.lines.length;
    this.lines.splice(this.voiceIndex, 0, { speaker: voiceSpeaker(ctx.mode), text: '' });
    const token = ++this.voiceToken;
    void storyVoice.request(ctx).then((line) => {
      // Too late if the slot already played: keep what the player saw.
      if (token === this.voiceToken && this.voice === null) this.voice = line;
    });
  }

  /** The personal line, fixed the first time its slot is shown. */
  private resolveVoice(): VoiceLine | null {
    const ctx = this.story.personal;
    if (!ctx) return null;
    if (!this.voice) this.voice = storyVoice.instant(ctx);
    return this.voice;
  }

  /* -------------------------------------------------------------- layout */

  private drawBackdrop(): void {
    const opaque = this.story.mode === 'ending';
    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x05080d, opaque ? 1 : 0.6)
      .setOrigin(0)
      .setDepth(DEPTH.overlay - 2)
      // Catches every click, so the HUD buttons underneath stay out of reach.
      .setInteractive()
      .on('pointerdown', () => this.advance());

    if (!opaque) return;
    // Ending: a slow rain of restored bits behind the dialogue.
    for (let i = 0; i < 46; i += 1) {
      const bit = this.add
        .text(Phaser.Math.Between(10, GAME.WIDTH - 10), Phaser.Math.Between(-GAME.HEIGHT, 0), Math.random() < 0.5 ? '0' : '1', {
          fontFamily: GAME.MONO,
          fontSize: `${Phaser.Math.Between(12, 22)}px`,
          color: Math.random() < 0.5 ? '#34d1ff' : '#ff4fd8',
        })
        .setAlpha(Phaser.Math.FloatBetween(0.15, 0.5))
        .setDepth(DEPTH.overlay - 1);
      this.tweens.add({
        targets: bit,
        y: GAME.HEIGHT + 30,
        duration: Phaser.Math.Between(5000, 11000),
        delay: Phaser.Math.Between(0, 4000),
        repeat: -1,
      });
    }
  }

  private drawHeading(): void {
    const { chapter, mode } = this.story;
    const top = mode === 'ending' ? 80 : 64;
    const label = this.add
      .text(GAME.WIDTH / 2, top, chapter.label, {
        fontFamily: GAME.MONO,
        fontSize: '15px',
        color: '#34d1ff',
        letterSpacing: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);
    const title = this.add
      .text(GAME.WIDTH / 2, top + 40, chapter.title, {
        fontFamily: GAME.FONT,
        fontSize: mode === 'ending' ? '52px' : '42px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1220',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    // Glitch-in: the heading jitters into place.
    for (const t of [label, title]) {
      t.setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, duration: 260 });
      this.tweens.add({ targets: t, x: t.x + 6, duration: 40, yoyo: true, repeat: 3 });
    }
  }

  private drawBox(): void {
    this.boxFrame = this.add
      .rectangle(BOX.x, BOX.y, BOX.w, BOX.h, 0x0a1024, 0.96)
      .setOrigin(0)
      .setStrokeStyle(3, SPEAKERS.echo.color, 1)
      .setDepth(DEPTH.overlay);

    const size = PORTRAIT_SIZE * PORTRAIT_SCALE;
    const px = BOX.x + 20 + size / 2;
    const py = BOX.y + BOX.h / 2;
    this.portraitFrame = this.add
      .rectangle(px, py, size + 12, size + 12, 0x111a38, 1)
      .setStrokeStyle(2, SPEAKERS.echo.color, 0.8)
      .setDepth(DEPTH.overlay);
    this.portrait = this.add
      .image(px, py, portraitKey('echo'))
      .setScale(PORTRAIT_SCALE)
      .setDepth(DEPTH.overlay + 1);
    // Idle bob so the narrator feels alive.
    this.tweens.add({ targets: this.portrait, y: py - 3, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    const textX = BOX.x + size + 50;
    this.nameTag = this.add
      .text(textX, BOX.y + 16, '', { fontFamily: GAME.MONO, fontSize: '15px', fontStyle: 'bold', color: SPEAKERS.echo.css })
      .setDepth(DEPTH.overlay + 1);
    this.body = this.add
      .text(textX, BOX.y + 44, '', {
        fontFamily: GAME.FONT,
        fontSize: '19px',
        color: '#e6edf7',
        lineSpacing: 6,
        wordWrap: { width: BOX.x + BOX.w - textX - 24 },
      })
      .setDepth(DEPTH.overlay + 1);
    this.more = this.add
      .text(BOX.x + BOX.w - 22, BOX.y + BOX.h - 16, '▼', { fontFamily: GAME.MONO, fontSize: '14px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay + 1)
      .setVisible(false);
    this.tweens.add({ targets: this.more, y: this.more.y + 4, duration: 350, yoyo: true, repeat: -1 });
    this.sourceTag = this.add
      .text(textX, BOX.y + 18, '', { fontFamily: GAME.MONO, fontSize: '11px', color: '#8a97b4' })
      .setDepth(DEPTH.overlay + 1);
    this.counter = this.add
      .text(BOX.x + BOX.w - 44, BOX.y + 16, '', { fontFamily: GAME.MONO, fontSize: '12px', color: '#6f7f9e' })
      .setOrigin(1, 0)
      .setDepth(DEPTH.overlay + 1);

    this.add
      .text(GAME.WIDTH / 2, BOX.y + BOX.h + 24, 'SPACE / ENTER / click  next        ESC  skip story', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#8a97b4',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);
  }

  /* --------------------------------------------------------------- flow */

  private showLine(): void {
    if (this.index === this.voiceIndex) {
      const voice = this.resolveVoice();
      if (voice) this.lines[this.index] = { speaker: voice.speaker, text: voice.text };
    }
    const line = this.lines[this.index];
    if (!line) {
      this.finish();
      return;
    }
    const who = SPEAKERS[line.speaker];
    this.boxFrame.setStrokeStyle(3, who.color, 1);
    this.portraitFrame.setStrokeStyle(2, who.color, 0.8);
    this.portrait.setTexture(portraitKey(line.speaker));
    this.nameTag.setText(who.name).setColor(who.css);
    const personal = this.index === this.voiceIndex && this.voice;
    this.sourceTag
      .setText(personal ? (this.voice?.source === 'ai' ? '◆ LIVE AI' : '◇ OFFLINE CACHE') : '')
      .setColor(this.voice?.source === 'ai' ? '#7ef2d0' : '#8a97b4')
      .setX(this.nameTag.x + this.nameTag.width + 12);
    this.counter.setText(`${this.index + 1}/${this.lines.length}`);
    this.more.setVisible(false);

    if (line.speaker === 'null') {
      // NULL glitches in: the box shakes and the screen stutters.
      this.cameras.main.shake(160, 0.006);
      this.tweens.add({ targets: this.portrait, x: this.portrait.x + 4, duration: 30, yoyo: true, repeat: 5 });
    }

    this.typed = 0;
    this.typing = true;
    this.body.setText('');
    this.typeTimer?.remove();
    this.typeTimer = this.time.addEvent({
      delay: TYPE_MS,
      loop: true,
      callback: () => this.typeNext(line.text),
    });
    sfx.play('select');
  }

  private typeNext(text: string): void {
    this.typed += 1;
    this.body.setText(text.slice(0, this.typed));
    if (this.typed >= text.length) this.endTyping();
  }

  private endTyping(): void {
    this.typing = false;
    this.typeTimer?.remove();
    this.typeTimer = undefined;
    const line = this.lines[this.index];
    if (line) this.body.setText(line.text);
    this.more.setVisible(true);
  }

  private advance(): void {
    if (this.done) return;
    if (this.typing) {
      this.endTyping();
      return;
    }
    this.index += 1;
    this.showLine();
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.typeTimer?.remove();
    if (this.story.storyId) markStorySeen(this.story.storyId);
    sfx.play('confirm');
    input.clearTransient();

    if (this.story.mode === 'intro') {
      if (this.story.resumeTrack) music.play(this.story.resumeTrack);
      this.scene.resume(SCENES.GAME);
      this.scene.stop();
      return;
    }
    if (this.story.result) this.scene.start(SCENES.RESULT, this.story.result);
    else this.scene.start(SCENES.LEVEL_SELECT);
  }
}
