import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { BIT_COLORS, BIT_TEX, createBitTextures } from '@/core/bitTextures';
import { createEntity } from '@/core/Registry';
import { TEX } from '@/core/textures';
import { levelHeight, levelWidth, kindForChar } from '@/data/legend';
import { Spring } from '@/entities/Spring';
import { Spikes } from '@/entities/Spikes';
import { isBitSolid } from '@/systems/BitSwitch';
import { tileCenter } from '@/utils/math';
import type { GameScene } from '@/scenes/GameScene';
import type { Goal } from '@/entities/Goal';
import type { BitState, LevelDef, TileKind } from '@/types';

/** An axis-aligned box in pixels, used for crush checks. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Turns a level definition into a playable world.
 *
 * Responsibilities:
 *  - draw tiles
 *  - build *merged* static bodies for solid and one-way runs
 *  - place objects through the entity registry
 *  - answer `isSolidAt()` for enemies and other systems
 *
 * It knows nothing about the player, HUD, or scoring.
 */
export class LevelManager {
  readonly tileSize: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly widthPx: number;
  readonly heightPx: number;

  readonly solids: Phaser.Physics.Arcade.StaticGroup;
  readonly oneways: Phaser.Physics.Arcade.StaticGroup;
  /** Bit Flip blocks, one static group per set. Only the active set has enabled bodies. */
  readonly bits: Record<BitState, Phaser.Physics.Arcade.StaticGroup>;

  goal?: Goal;
  /** The set of bit blocks that is currently solid. */
  bitState: BitState = 0;

  private solidGrid = new Set<string>();
  private bitGrid = new Map<string, TileKind>();
  private bitImages: Record<BitState, Phaser.GameObjects.Image[]> = { 0: [], 1: [] };
  private spawned: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private scene: GameScene,
    private def: LevelDef,
  ) {
    this.tileSize = def.tileSize ?? GAME.TILE_SIZE;
    this.widthTiles = levelWidth(def);
    this.heightTiles = levelHeight(def);
    this.widthPx = this.widthTiles * this.tileSize;
    this.heightPx = this.heightTiles * this.tileSize;

    this.solids = scene.physics.add.staticGroup();
    this.oneways = scene.physics.add.staticGroup();
    this.bits = { 0: scene.physics.add.staticGroup(), 1: scene.physics.add.staticGroup() };

    createBitTextures(scene);
  }

  build(): void {
    this.buildTiles();
    this.buildBodies();
    this.spawnObjects();
    this.applyBitState(this.bitState, false);

    this.scene.physics.world.setBounds(0, 0, this.widthPx, this.heightPx);
  }

  /** Tile coordinates -> centre of that tile, in pixels. */
  tileToWorld(tx: number, ty: number): { x: number; y: number } {
    return { x: tileCenter(tx, this.tileSize), y: tileCenter(ty, this.tileSize) };
  }

  /** Is the tile under this world position solid? Used for ledge detection. */
  isSolidAt(px: number, py: number): boolean {
    const col = Math.floor(px / this.tileSize);
    const row = Math.floor(py / this.tileSize);
    const key = `${col},${row}`;
    if (this.solidGrid.has(key)) return true;
    return isBitSolid(this.bitGrid.get(key) ?? null, this.bitState);
  }

  /** Does this level contain any Bit Flip blocks? */
  get hasBits(): boolean {
    return this.bitGrid.size > 0;
  }

  /**
   * Make `state`'s blocks solid and the other set ghostly.
   * Call `wouldCrush` first: this method does not protect the player.
   */
  applyBitState(state: BitState, animate = true): void {
    this.bitState = state;
    for (const bit of [0, 1] as const) {
      const active = bit === state;
      for (const child of this.bits[bit].getChildren()) {
        const body = (child as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.StaticBody;
        body.enable = active;
      }
      for (const image of this.bitImages[bit]) {
        this.scene.tweens.killTweensOf(image);
        image.setDepth(active ? DEPTH.tiles : DEPTH.tiles - 1);
        if (animate && active) {
          image.setAlpha(1).setScale(0.82);
          this.scene.tweens.add({ targets: image, scale: 1, duration: 140, ease: 'Back.Out' });
        } else {
          image.setScale(1).setAlpha(active ? 1 : 0.2);
        }
      }
    }
  }

  /** Would the blocks of `state` overlap this box if they became solid? */
  bitsOverlap(state: BitState, box: Box, inset = 2): boolean {
    for (const child of this.bits[state].getChildren()) {
      const rect = child as Phaser.GameObjects.Rectangle;
      const left = rect.x - rect.width / 2;
      const top = rect.y - rect.height / 2;
      if (
        box.left + inset < left + rect.width &&
        box.right - inset > left &&
        box.top + inset < top + rect.height &&
        box.bottom - inset > top
      ) {
        return true;
      }
    }
    return false;
  }

  /** Flash the blocks of `state`, used when a flip is refused. */
  pulseBits(state: BitState): void {
    for (const image of this.bitImages[state]) {
      this.scene.tweens.killTweensOf(image);
      image.setAlpha(0.7).setTint(0xffffff);
      this.scene.tweens.add({
        targets: image,
        alpha: 0.2,
        duration: 260,
        onComplete: () => image.clearTint(),
      });
    }
  }

  /** Accent colour of a bit set, for particles and HUD. */
  bitColor(state: BitState): number {
    return BIT_COLORS[state].hex;
  }

  private kindAt(x: number, y: number): TileKind | null {
    const row = this.def.map[y];
    if (!row) return null;
    const char = row[x] ?? '.';
    return kindForChar(this.def, char);
  }

  private buildTiles(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      for (let x = 0; x < this.widthTiles; x++) {
        const kind = this.kindAt(x, y);
        if (!kind) continue;

        const px = tileCenter(x, this.tileSize);
        const py = tileCenter(y, this.tileSize);

        switch (kind) {
          case 'solid': {
            this.solidGrid.add(`${x},${y}`);
            const exposedTop = this.kindAt(x, y - 1) !== 'solid';
            this.scene.add
              .image(px, py, exposedTop ? TEX.tileGrass : TEX.tileDirt)
              .setDepth(DEPTH.tiles);
            break;
          }
          case 'oneway':
            this.scene.add.image(px, py, TEX.tileOneway).setDepth(DEPTH.oneway);
            break;
          case 'spike':
            this.spawned.push(new Spikes(this.scene, px, py));
            break;
          case 'spring':
            this.spawned.push(new Spring(this.scene, px, py));
            break;
          case 'bit0':
          case 'bit1': {
            const bit: BitState = kind === 'bit0' ? 0 : 1;
            this.bitGrid.set(`${x},${y}`, kind);
            const image = this.scene.add.image(px, py, bit === 0 ? BIT_TEX.bit0 : BIT_TEX.bit1);
            this.bitImages[bit].push(image.setDepth(DEPTH.tiles));
            break;
          }
        }
      }
    }
  }

  /**
   * One body per contiguous run of tiles, not one per tile. Fewer bodies means
   * fewer collision checks and no "catching" on seams between tiles.
   */
  private buildBodies(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      this.buildRunsInRow(y, 'solid', this.solids);
      this.buildRunsInRow(y, 'oneway', this.oneways, true);
      this.buildRunsInRow(y, 'bit0', this.bits[0]);
      this.buildRunsInRow(y, 'bit1', this.bits[1]);
    }
  }

  private buildRunsInRow(
    y: number,
    kind: TileKind,
    group: Phaser.Physics.Arcade.StaticGroup,
    oneWay = false,
  ): void {
    let runStart = -1;

    const close = (endExclusive: number) => {
      if (runStart < 0) return;
      const count = endExclusive - runStart;
      const width = count * this.tileSize;
      const cx = runStart * this.tileSize + width / 2;
      const cy = y * this.tileSize + this.tileSize / 2;

      const rect = this.scene.add.rectangle(cx, cy, width, this.tileSize, 0x000000, 0);
      this.scene.physics.add.existing(rect, true);
      const body = rect.body as Phaser.Physics.Arcade.StaticBody;
      if (oneWay) {
        // Only the top face collides: jump up through it, stand on top.
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
      }
      group.add(rect);
      runStart = -1;
    };

    for (let x = 0; x <= this.widthTiles; x++) {
      const matches = x < this.widthTiles && this.kindAt(x, y) === kind;
      if (matches && runStart < 0) runStart = x;
      if (!matches) close(x);
    }
  }

  private spawnObjects(): void {
    for (const spec of this.def.objects ?? []) {
      const world = {
        ...spec,
        x: tileCenter(spec.x, this.tileSize),
        y: tileCenter(spec.y, this.tileSize),
      };

      const object = createEntity(this.scene, world);
      if (!object) continue;
      this.spawned.push(object);

      if (spec.type === 'goal') this.goal = object as Goal;
    }
  }
}
