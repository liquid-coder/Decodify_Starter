import type Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { oracle, type OracleSource } from '@/ai/oracle';
import { runStats } from '@/ai/runStats';
import { Npc, type NpcOptions } from '@/entities/Npc';
import type { GameScene } from '@/scenes/GameScene';

/**
 * An NPC whose dialogue is written from your live run stats.
 *
 * It starts with deterministic lines (so the first bump always has something
 * specific to say), asks the model in the background, and swaps in the reply
 * if one arrives while the NPC still exists. A small tag under the name shows
 * whether the current lines came from the AI or the offline fallback.
 */
export class OracleNpc extends Npc {
  private statusTag: Phaser.GameObjects.Text;
  private lastConsultDeaths = -1;
  private consulting = false;
  private readonly hasAuthoredLines: boolean;

  constructor(scene: GameScene, x: number, y: number, options: NpcOptions) {
    super(scene, x, y, options);
    this.hasAuthoredLines = options.lines.length > 0;
    this.setTint(0x7fe6ff);

    this.statusTag = scene.add
      .text(x, y + 32, '', {
        fontFamily: GAME.MONO,
        fontSize: '9px',
        color: '#7fe6ff',
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.npcs);

    // A slow hover makes it read as a hologram rather than a person.
    scene.tweens.add({ targets: this, y: y - 3, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // Authored lines from the level win over the generic fallback for the first bump.
    if (!this.hasAuthoredLines) this.setLines(oracle.instant(runStats.snapshot(), 'greeting').lines);
    this.setSource(oracle.lastSource);
    this.refresh();

    this.once('destroy', () => this.statusTag.destroy());
  }

  override talk(time: number): void {
    // New deaths since the last consult? Ask again so advice stays current.
    if (runStats.snapshot().deaths !== this.lastConsultDeaths) this.refresh();
    super.talk(time);
  }

  private refresh(): void {
    if (this.consulting) return;
    const stats = runStats.snapshot();
    this.lastConsultDeaths = stats.deaths;
    this.consulting = true;

    void oracle.consult(stats, 'greeting').then((reply) => {
      this.consulting = false;
      if (!this.active) return; // scene restarted while we waited
      // Offline with nothing to react to yet: the level designer's lines are better.
      const keepAuthored = reply.source === 'offline' && stats.deaths === 0 && this.hasAuthoredLines;
      if (!keepAuthored) this.setLines(reply.lines);
      this.setSource(reply.source);
    });
  }

  private setSource(source: OracleSource): void {
    this.statusTag.setText(source === 'ai' ? '◆ AI LINK' : '◇ OFFLINE CACHE');
    this.statusTag.setColor(source === 'ai' ? '#7fe6ff' : '#9aa7bd');
  }
}
