import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { oracle } from '@/ai/oracle';
import { runStats } from '@/ai/runStats';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { createPlayer } from '@/content/player';
import type { Coin } from '@/entities/Coin';
import type { Enemy } from '@/entities/Enemy';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import type { Npc } from '@/entities/Npc';
import type { Player } from '@/entities/Player';
import type { Spring } from '@/entities/Spring';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { BitSwitch } from '@/systems/BitSwitch';
import { TuningPanel } from '@/ui/TuningPanel';
import type { BitState, DeathCause, LevelDef, RunResult } from '@/types';
import { CHAPTERS, ENDING, ENDING_AFTER, sealedEnding, storySeen } from '@/data/story';
import { CARD_LEVELS, CARD_TOTAL } from '@/data/cards';
import { journey, type StoryContext } from '@/ai/storyVoice';
import { levelClock } from '@/systems/LevelClock';
import { music, type TrackName } from '@/audio/music';
import type { StorySceneData } from '@/scenes/StoryScene';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
}

/** `${levelId}:${deaths}` of the last Oracle hint, so a restart does not repeat it. */
let lastHintKey = '';

interface GameSceneData {
  levelId?: string;
  /** True when restarting after a death: keeps the active checkpoint. */
  respawn?: boolean;
}

/**
 * The level scene: builds the world, owns the player, and resolves every
 * interaction (collect, stomp, hurt, bounce, finish).
 *
 * Deliberately flat — you can read it top to bottom. Systems live in
 * `src/systems` so this file stays about *rules*, not plumbing.
 */
export class GameScene extends Phaser.Scene {
  groups!: WorldGroups;
  level!: LevelManager;
  player!: Player;
  levelDef!: LevelDef;

  private finished = false;
  private dying = false;
  private tuning?: TuningPanel;
  /** Bit Flip state machine; the LevelManager applies its state to the blocks. */
  bitSwitch = new BitSwitch();
  /** Last-seen platform positions, so we can compute their per-frame motion. */
  private platformPrev = new Map<MovingPlatform, { x: number; y: number }>();

  constructor() {
    super(SCENES.GAME);
  }

  create(data: GameSceneData): void {
    const levelId = data.levelId ?? gameState.currentLevelId;
    const def = getLevel(levelId);
    if (!def) {
      this.scene.start(SCENES.LEVEL_SELECT);
      return;
    }

    this.levelDef = def;
    this.finished = false;
    this.dying = false;
    this.platformPrev.clear();
    // Stats survive deaths and game-over retries; they reset on a new level or a clear.
    runStats.start();
    journey.start();
    if (!data.respawn) gameState.clearCheckpoint();
    gameState.startLevel(def.id);
    input.clearTransient();

    const checkpoint = gameState.checkpoint;
    this.bitSwitch = new BitSwitch(checkpoint?.bit ?? 0);

    this.physics.world.gravity.y = TUNING.gravity;

    const theme = resolveTheme(def.theme);
    createBackground(this, theme, (def.map[0]?.length ?? 0) * GAME.TILE_SIZE);

    this.groups = {
      coins: this.physics.add.group({ allowGravity: false }),
      enemies: this.physics.add.group(),
      npcs: this.physics.add.staticGroup(),
      springs: this.physics.add.staticGroup(),
      hazards: this.physics.add.staticGroup(),
      platforms: this.physics.add.group({ allowGravity: false }),
    };

    this.level = new LevelManager(this, def);
    this.level.bitState = this.bitSwitch.state;
    this.level.build();

    const spawn = checkpoint
      ? { x: checkpoint.x, y: checkpoint.y }
      : this.level.tileToWorld(def.playerStart.x, def.playerStart.y);
    this.player = createPlayer(this, spawn.x, spawn.y);

    this.setupCamera();
    this.setupCollisions();

    // HUD is a parallel scene so it never scrolls or fades with the camera.
    this.scene.launch(SCENES.HUD, { levelId: def.id });
    this.scene.bringToTop(SCENES.HUD);

    const levelTrack: TrackName = def.theme === 'archive' ? 'archive' : 'meadow';
    music.play(levelTrack);

    // First visit to a level: its story chapter plays over the frozen level.
    const chapter = CHAPTERS[def.id];
    if (chapter && !data.respawn && !storySeen(def.id)) {
      const story: StorySceneData = {
        chapter,
        storyId: def.id,
        mode: 'intro',
        resumeTrack: levelTrack,
        // Chapter 1 has no journey yet to comment on.
        personal: def.id === CARD_LEVELS[0] ? undefined : this.storyContext('chapter', chapter.title),
      };
      this.scene.launch(SCENES.STORY, story);
      this.scene.bringToTop(SCENES.STORY);
    }

    bus.emit('level:started', {
      levelId: def.id,
      name: def.name,
      hint: def.hint,
      lives: gameState.lives,
      coins: gameState.coins,
      score: gameState.score,
    });

    this.bindKeys();
    this.maybeOracleHint();

    this.events.once('shutdown', () => {
      this.scene.stop(SCENES.HUD);
      this.tuning?.destroy();
      this.tuning = undefined;
    });
  }

  override update(time: number, delta: number): void {
    if (!this.level || !this.player) return;

    // Live-tunable gravity.
    this.physics.world.gravity.y = TUNING.gravity;

    if (this.finished || this.dying) return;

    if (input.consumeFlip()) this.tryBitFlip();
    this.player.update(time, delta);
    this.carryRiders();

    if (this.player.y > this.level.heightPx + 120) this.killPlayer('fall');
  }

  /* ------------------------------------------------------------- setup */

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.level.widthPx, Math.max(this.level.heightPx, GAME.HEIGHT));
    cam.startFollow(this.player, true, 0.14, 0.14);
    cam.setDeadzone(150, 90);
    cam.fadeIn(220, 0, 0, 0);
  }

  private setupCollisions(): void {
    this.physics.add.collider(this.player, this.level.solids);
    this.physics.add.collider(this.player, this.level.oneways);
    this.physics.add.collider(this.player, this.groups.platforms);
    this.physics.add.collider(this.player, this.level.bits[0]);
    this.physics.add.collider(this.player, this.level.bits[1]);

    this.physics.add.collider(this.groups.enemies, this.level.solids);
    this.physics.add.collider(this.groups.enemies, this.level.oneways);
    this.physics.add.collider(this.groups.enemies, this.groups.platforms);
    this.physics.add.collider(this.groups.enemies, this.level.bits[0]);
    this.physics.add.collider(this.groups.enemies, this.level.bits[1]);
    this.physics.add.collider(this.groups.enemies, this.groups.enemies);

    this.physics.add.overlap(this.player, this.groups.coins, (_p, object) => {
      this.handleCoin(object as Coin);
    });

    this.physics.add.overlap(this.player, this.groups.enemies, (_p, object) => {
      this.handleEnemy(object as Enemy);
    });

    this.physics.add.overlap(this.player, this.groups.hazards, () => {
      this.killPlayer('hazard');
    });

    this.physics.add.overlap(this.player, this.groups.springs, (_p, object) => {
      this.handleSpring(object as Spring);
    });

    this.physics.add.overlap(this.player, this.groups.npcs, (_p, object) => {
      (object as Npc).talk(this.time.now);
    });

    if (this.level.goal) {
      this.physics.add.overlap(this.player, this.level.goal, () => {
        this.completeLevel();
      });
    }
  }

  private bindKeys(): void {
    this.input.keyboard?.on('keydown-ESC', () => this.pauseGame());
    this.input.keyboard?.on('keydown-P', () => this.pauseGame());
    this.input.keyboard?.on('keydown-R', () => {
      // A manual restart is a fresh attempt: it forgets the checkpoint.
      if (!this.finished) this.scene.restart({ levelId: this.levelDef.id });
    });
    this.input.keyboard?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
  }

  /* ---------------------------------------------------------- bit flip */

  /**
   * Swap which set of 0/1 blocks is solid.
   *
   * Fairness rule: the flip is refused if the incoming blocks would close on
   * the player. Enemies get no such mercy: any enemy caught inside the
   * incoming blocks is crushed and scores as a stomp.
   */
  tryBitFlip(): void {
    if (!this.level.hasBits) return;

    const body = this.player.body;
    const box = { left: body.left, top: body.top, right: body.right, bottom: body.bottom };
    const outcome = this.bitSwitch.tryFlip(this.time.now, (incoming) =>
      this.level.bitsOverlap(incoming, box),
    );

    if (outcome === 'cooldown') return;
    if (outcome === 'blocked') {
      const refused: BitState = this.bitSwitch.state === 0 ? 1 : 0;
      this.level.pulseBits(refused);
      this.cameras.main.shake(60, 0.002);
      bus.emit('bit:blocked', { state: refused });
      return;
    }

    const state = this.bitSwitch.state;
    this.crushEnemiesIn(state);
    this.level.applyBitState(state);
    this.cameras.main.flash(70, ...this.flashRgb(state), false);
    this.burst(this.player.x, this.player.y, this.level.bitColor(state), 6);
    bus.emit('bit:flipped', { state });
  }

  private crushEnemiesIn(state: BitState): void {
    for (const child of this.groups.enemies.getChildren()) {
      const enemy = child as Enemy;
      if (!enemy.alive) continue;
      const b = enemy.body;
      if (!this.level.bitsOverlap(state, { left: b.left, top: b.top, right: b.right, bottom: b.bottom }, 4)) {
        continue;
      }
      enemy.kill();
      gameState.addScore(enemy.points);
      this.burst(enemy.x, enemy.y, this.level.bitColor(state), 10);
    }
  }

  private flashRgb(state: BitState): [number, number, number] {
    const c = this.level.bitColor(state);
    return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
  }

  /* ------------------------------------------------------ adaptive hint */

  /**
   * On the 2nd death in a level and every 2nd one after, the Oracle whispers a tip through the HUD
   * toast, even in levels without an Oracle NPC. The fallback tip shows
   * at once if the model is slow or offline; nothing here blocks play.
   */
  private maybeOracleHint(): void {
    const stats = runStats.snapshot();
    if (stats.deaths < 2 || stats.deaths % 2 !== 0) return;
    const key = `${stats.levelId}:${stats.deaths}`;
    if (key === lastHintKey) return;
    lastHintKey = key;

    // The HUD shows the level hint ~0.4 s after a restart, so wait until 1.2 s
    // to avoid being overwritten. Then show the AI reply if it is in, or the
    // deterministic tip at 3 s at the latest.
    let reply: string[] | null = null;
    let shown = false;
    let ready = false;
    const show = (lines: string[]) => {
      if (shown || !this.scene.isActive()) return;
      shown = true;
      bus.emit('toast', { text: `ORACLE › ${lines.join(' ')}` });
    };

    void oracle.consult(stats, 'hint').then((result) => {
      reply = result.lines;
      if (ready) show(reply);
    });
    this.time.delayedCall(1200, () => {
      ready = true;
      if (reply) show(reply);
    });
    this.time.delayedCall(3000, () => show(oracle.instant(stats, 'hint').lines));
  }

  /* -------------------------------------------------------- checkpoints */

  /**
   * Make (x, y) the respawn point for this level. Checkpoint entities call
   * this on overlap. Returns false if it was already the active checkpoint.
   */
  reachCheckpoint(x: number, y: number): boolean {
    const current = gameState.checkpoint;
    if (current && current.levelId === this.levelDef.id && current.x === x && current.y === y) {
      return false;
    }
    gameState.setCheckpoint({ levelId: this.levelDef.id, x, y, bit: this.bitSwitch.state });
    bus.emit('checkpoint:reached', { x, y });
    return true;
  }

  /* ------------------------------------------------------- interaction */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    gameState.addCoin();
    this.burst(coin.x, coin.y, 0xffd166, 6);
  }

  private handleEnemy(enemy: Enemy): void {
    if (!enemy.alive) return;

    const player = this.player;
    const stomping = player.body.velocity.y > 40 && player.body.bottom <= enemy.body.top + 18;

    if (stomping) {
      enemy.kill();
      player.bounce();
      gameState.addScore(enemy.points);
      this.burst(enemy.x, enemy.y, 0x9a6cff, 8);
      this.cameras.main.shake(70, 0.0035);
      return;
    }

    if (!player.hurt(enemy.x, this.time.now)) return;
    this.burst(player.x, player.y, 0xff6b6b, 5);
    bus.emit('player:hurt', { levelId: this.levelDef.id, x: player.x, y: player.y });
    if (!gameState.loseLife()) this.gameOver();
  }

  private handleSpring(spring: Spring): void {
    const player = this.player;
    // Only launch when not already travelling upward: avoids re-triggering.
    if (player.body.velocity.y < -50 || !spring.canTrigger()) return;
    spring.trigger();
    player.springBounce();
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 6);
  }

  /* ------------------------------------------------------------- state */

  /** Public so custom hazards can kill the player with a cause. */
  killPlayer(cause: DeathCause = 'hazard'): void {
    if (this.dying || this.finished) return;
    this.dying = true;

    bus.emit('player:died', {
      levelId: this.levelDef.id,
      x: this.player.x,
      y: this.player.y,
      cause,
    });
    this.player.kill();
    const alive = gameState.loseLife();
    this.cameras.main.shake(140, 0.009);

    this.time.delayedCall(780, () => {
      if (alive) this.scene.restart({ levelId: this.levelDef.id, respawn: true });
      else this.gameOver();
    });
  }

  private gameOver(): void {
    if (this.finished) return;
    this.time.delayedCall(120, () => this.finishRun('gameover'));
  }

  private completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;

    save.recordBest(this.levelDef.id, {
      coins: gameState.levelCoins,
      score: gameState.score,
    });

    const next = nextLevel(this.levelDef.id);
    if (next) save.unlock(next.id);

    bus.emit('level:complete', {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.score,
      lives: gameState.lives,
    });

    this.burst(this.player.x, this.player.y - 24, 0x7ef2d0, 18);
    this.cameras.main.flash(180, 255, 255, 255);

    this.time.delayedCall(550, () => this.finishRun('complete'));
  }

  private finishRun(outcome: RunResult['outcome']): void {
    if (this.finished && outcome === 'gameover') return;
    this.finished = true;

    const result: RunResult = {
      outcome,
      levelId: this.levelDef.id,
      coins: gameState.coins,
      score: gameState.score,
      lives: outcome === 'gameover' ? 0 : gameState.lives,
    };

    this.scene.stop(SCENES.HUD);
    if (outcome === 'complete' && this.levelDef.id === ENDING_AFTER) {
      const story = this.endingStory(result);
      if (story) {
        this.scene.start(SCENES.STORY, story);
        return;
      }
    }
    this.scene.start(SCENES.RESULT, result);
  }

  /**
   * Clearing the last level: all five Cipher Cards open the Vault (true
   * ending, shown once); otherwise the sealed ending lists the missing cards
   * every time, so the player knows where to look.
   */
  private endingStory(result: RunResult): StorySceneData | null {
    const owned = CARD_LEVELS.map((id) => save.hasCard(id));
    const count = owned.filter(Boolean).length;
    if (count === CARD_TOTAL) {
      if (storySeen('ending')) return null;
      return {
        chapter: ENDING,
        storyId: 'ending',
        mode: 'ending',
        result,
        blueprint: owned,
        track: 'ending',
        personal: this.storyContext('true-ending', ENDING.title),
      };
    }
    const missing = CARD_LEVELS.flatMap((id, i) =>
      owned[i] ? [] : [{ number: i + 1, levelId: id, levelName: getLevel(id)?.name ?? id }],
    );
    const chapter = sealedEnding(count, CARD_TOTAL, missing);
    return {
      chapter,
      mode: 'ending',
      result,
      blueprint: owned,
      track: 'story',
      personal: this.storyContext('sealed-ending', chapter.title),
    };
  }

  /** Journey facts for the story's personal line (see src/ai/storyVoice.ts). */
  private storyContext(mode: StoryContext['mode'], chapterTitle: string): StoryContext {
    const clear = levelClock.lastClear;
    const prevLevel = clear ? getLevel(clear.levelId) : undefined;
    return {
      mode,
      chapterTitle,
      previous:
        clear && prevLevel
          ? {
              levelId: clear.levelId,
              name: prevLevel.name,
              deaths: journey.deathsIn(clear.levelId),
              ms: clear.ms,
              packets: clear.packets,
              packetTotal: clear.packetTotal,
            }
          : undefined,
      totalDeaths: journey.totalDeaths,
      cardsOwned: save.cardCount(CARD_LEVELS),
      cardTotal: CARD_TOTAL,
      // Cards in levels already beaten but not found.
      missedCards: CARD_LEVELS.flatMap((id, i) => (save.bestFor(id) && !save.hasCard(id) ? [i + 1] : [])),
    };
  }

  private pauseGame(): void {
    if (this.finished || this.dying) return;
    this.scene.pause();
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelDef.id });
  }

  /* -------------------------------------------------------- platform ride */

  /**
   * Carry whoever stands on a moving platform by its per-frame motion.
   *
   * We cannot use `platform.body.deltaX()` here: Arcade resets its delta after
   * the physics step, so by the time the scene's `update` runs it is always 0.
   * Instead we remember where each platform was last frame and move the rider
   * by the difference.
   */
  private carryRiders(): void {
    const body = this.player.body;
    const seen = new Set<MovingPlatform>();

    for (const child of this.groups.platforms.getChildren()) {
      const platform = child as MovingPlatform;
      const platformBody = platform.body;
      if (!platformBody || !platformBody.enable) continue;

      seen.add(platform);
      const prev = this.platformPrev.get(platform);
      const dx = prev ? platform.x - prev.x : 0;
      const dy = prev ? platform.y - prev.y : 0;
      this.platformPrev.set(platform, { x: platform.x, y: platform.y });
      if (dx === 0 && dy === 0) continue;

      if (!body.blocked.down) continue;
      if (Math.abs(body.bottom - platformBody.top) > 8) continue;
      if (body.right <= platformBody.left || body.left >= platformBody.right) continue;

      this.player.x += dx;
      this.player.y += dy;
    }

    for (const platform of this.platformPrev.keys()) {
      if (!seen.has(platform)) this.platformPrev.delete(platform);
    }
  }

  /* ------------------------------------------------------------ effects */

  private burst(x: number, y: number, tint: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 60, max: 190 },
      angle: { min: 200, max: 340 },
      lifespan: 420,
      gravityY: 520,
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      tint,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(700, () => emitter.destroy());
  }
}
