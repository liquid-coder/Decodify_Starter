import type Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { ARCHIVE_TEX, createArchiveTextures } from '@/core/archiveTextures';
import { bus } from '@/core/EventBus';
import { Coin } from '@/entities/Coin';
import { gameState } from '@/systems/GameState';
import type { GameScene } from '@/scenes/GameScene';

/** Bonus for recovering every packet in a level. */
export const FULL_DECODE_BONUS = 500;

interface PacketTally {
  total: number;
  collected: number;
  letters: string[];
}

/** One tally per scene instance, so a restart starts a fresh count. */
const tallies = new WeakMap<Phaser.Scene, PacketTally>();

function tallyFor(scene: Phaser.Scene): PacketTally {
  let tally = tallies.get(scene);
  if (!tally) {
    tally = { total: 0, collected: 0, letters: [] };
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
 */
export class Packet extends Coin {
  readonly letter: string;
  private label: Phaser.GameObjects.Text;

  constructor(scene: GameScene, x: number, y: number, letter: string) {
    super(scene, x, y);
    createArchiveTextures(scene);
    this.setTexture(ARCHIVE_TEX.packet);
    this.body.setSize(22, 22);
    this.body.setOffset(3, 3);

    this.letter = (letter.trim()[0] ?? '?').toUpperCase();
    tallyFor(scene).total += 1;

    this.label = scene.add
      .text(x, y, this.letter, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#7fe6ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.items + 1);

    // Glow pulse so packets read as more important than coins.
    scene.tweens.add({
      targets: this,
      alpha: 0.7,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    this.once('destroy', () => this.label.destroy());
  }

  preUpdate(): void {
    // Keep the letter on the bobbing shard.
    this.label.setPosition(this.x, this.y).setAlpha(this.alpha);
  }

  override collect(): boolean {
    if (!super.collect()) return false;

    const tally = tallyFor(this.scene);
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
}
