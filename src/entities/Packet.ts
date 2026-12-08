import type Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ARCHIVE_TEX, createArchiveTextures } from '@/core/archiveTextures';
import { bus } from '@/core/EventBus';
import { Coin } from '@/entities/Coin';
import { gameState } from '@/systems/GameState';
import { packetGate, type PacketGate } from '@/utils/archiveRules';
import type { GameScene } from '@/scenes/GameScene';

/** Bonus for recovering every packet in a level. */
export const FULL_DECODE_BONUS = 500;

/** How often touching a locked packet may repeat its warning. */
const LOCKED_WARN_MS = 1200;

interface PacketTally {
  total: number;
  collected: number;
  letters: string[];
  /** The level's word in order, one letter per packet. */
  sequence: string[];
  /** Scene time before which a locked-packet warning stays quiet. */
  warnAt: number;
}

/** One tally per scene instance, so a restart starts a fresh count. */
const tallies = new WeakMap<Phaser.Scene, PacketTally>();

function tallyFor(scene: Phaser.Scene): PacketTally {
  let tally = tallies.get(scene);
  if (!tally) {
    tally = { total: 0, collected: 0, letters: [], sequence: [], warnAt: 0 };
    tallies.set(scene, tally);
    // A restarted GameScene reuses the same object: reset on shutdown.
    scene.events.once('shutdown', () => tallies.delete(scene));
  }
  return tally;
}

/** Packets counted in this scene so far, for HUD or exits that need them. */
export function packetTally(scene: Phaser.Scene): Readonly<PacketTally> {
  return tallyFor(scene);
}

/**
 * Decode Packet: a lettered data shard. It rides the coin pipeline (so the
 * GameScene already collects it and awards coin points), then adds its own
 * event and a bonus when the whole word in a level is recovered.
 *
 * Packets decode in order: the level JSON order is the word's order
 * (D-E-C-O-D-E). Only the next letter is live; later ones are dimmed and
 * refuse to be taken, with a hint naming the letter you still need.
 */
export class Packet extends Coin {
  readonly letter: string;
  /** Position of this packet in the level's word. */
  readonly index: number;
  private label: Phaser.GameObjects.Text;
  private gate: PacketGate | null = null;
  private pulse: Phaser.Tweens.Tween | null = null;

  constructor(scene: GameScene, x: number, y: number, letter: string) {
    super(scene, x, y);
    createArchiveTextures(scene);
    this.setTexture(ARCHIVE_TEX.packet);
    this.body.setSize(22, 22);
    this.body.setOffset(3, 3);

    this.letter = (letter.trim()[0] ?? '?').toUpperCase();
    const tally = tallyFor(scene);
    this.index = tally.total;
    tally.total += 1;
    tally.sequence.push(this.letter);

    this.label = scene.add
      .text(x, y, this.letter, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#7fe6ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.items + 1);

    this.once('destroy', () => this.label.destroy());
    this.refreshGate();
  }

  preUpdate(): void {
    if (!this.collected) this.refreshGate();
    // Keep the letter on the bobbing shard.
    this.label.setPosition(this.x, this.y).setAlpha(this.alpha).setScale(this.scale);
  }

  /** Switch between the live look (next letter) and the dimmed locked look. */
  private refreshGate(): void {
    const gate = packetGate(this.index, tallyFor(this.scene).collected);
    if (gate === this.gate) return;
    this.gate = gate;

    this.pulse?.stop();
    this.pulse = null;
    if (gate === 'next') {
      this.setAlpha(1).setScale(1).clearTint();
      this.label.setColor('#7fe6ff');
      // Pulse so the live packet reads as the one to go for.
      this.pulse = this.scene.tweens.add({
        targets: this,
        scale: 1.18,
        duration: 450,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    } else {
      this.setAlpha(0.35).setScale(1).setTint(0x6a7894);
      this.label.setColor('#8a97b4');
    }
  }

  override collect(): boolean {
    const tally = tallyFor(this.scene);
    if (!this.collected && packetGate(this.index, tally.collected) === 'locked') {
      this.warnLocked(tally);
      return false;
    }
    if (!super.collect()) return false;

    tally.collected += 1;
    tally.letters.push(this.letter);
    bus.emit('packet:collected', {
      letter: this.letter,
      count: tally.collected,
      total: tally.total,
    });

    if (tally.collected === tally.total) {
      gameState.addScore(FULL_DECODE_BONUS);
      bus.emit('toast', { text: `ARCHIVE DECODED: ${tally.letters.join('')}  +${FULL_DECODE_BONUS}` });
    }
    return true;
  }

  private warnLocked(tally: PacketTally): void {
    const now = this.scene.time.now;
    if (now < tally.warnAt) return;
    tally.warnAt = now + LOCKED_WARN_MS;

    const need = tally.sequence[tally.collected] ?? '?';
    const word = tally.sequence.join('');
    bus.emit('packet:locked', { letter: this.letter, need });
    bus.emit('toast', { text: `Decode in order (${word}): find "${need}" first` });

    // Short refusal shake on the shard.
    this.scene.tweens.add({ targets: this, x: this.x + 3, duration: 40, yoyo: true, repeat: 3 });
  }
}
