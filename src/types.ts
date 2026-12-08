/**
 * Shared, framework-free types.
 *
 * Everything here is data only. Nothing in this file imports Phaser, which is
 * why the level validator and the unit tests can use it in plain Node.
 */

/** The kinds of tile the level loader understands. */
export type TileKind = 'solid' | 'oneway' | 'spike' | 'spring' | 'bit0' | 'bit1';

/** Why the player died. Used by the Oracle for adaptive hints. */
export type DeathCause = 'fall' | 'hazard';

/** Which set of Bit Flip blocks is currently solid. */
export type BitState = 0 | 1;

/** A point in **tile** units (fractional values are allowed). */
export interface TilePoint {
  x: number;
  y: number;
}

/**
 * One thing to place in a level. `type` is looked up in the entity registry,
 * so participants add new object types without touching the loader.
 */
export interface SpawnSpec {
  type: string;
  x: number;
  y: number;
  [key: string]: unknown;
}

/**
 * A level is plain JSON: a rectangular ASCII map plus a list of objects.
 * See docs/LEVEL_FORMAT.md for a guided tour.
 */
export interface LevelDef {
  id: string;
  world: number;
  name: string;
  /** Visual theme. Defaults to `meadow`. */
  theme?: ThemeName;
  /** Optional override; defaults to GAME.TILE_SIZE (32). */
  tileSize?: number;
  /** Where the player appears, in tile units. */
  playerStart: TilePoint;
  /** Maps single characters in `map` to a tile kind. Unlisted chars are empty. */
  legend: Record<string, TileKind>;
  /** Equal-length rows of characters. */
  map: string[];
  /** Enemies, coins, NPCs, the goal, platforms… */
  objects?: SpawnSpec[];
  /** Short line shown when the level starts. */
  hint?: string;
}

export type ThemeName = 'meadow' | 'cave' | 'dusk' | 'archive';

/** Theme colours + which tile textures to draw. */
export interface Theme {
  sky: number;
  hillFar: number;
  hillNear: number;
  cloud: number;
  accent: number;
}

/** Payloads for the global event bus. Add your own events here. */
export interface GameEvents {
  'coins:changed': { coins: number };
  'lives:changed': { lives: number };
  'score:changed': { score: number };
  'level:started': {
    levelId: string;
    name: string;
    hint?: string;
    lives: number;
    coins: number;
    score: number;
  };
  'level:complete': { levelId: string; coins: number; score: number; lives: number };
  'game:over': { levelId: string; coins: number; score: number };
  toast: { text: string };
  'tuning:changed': { key: string; value: number };

  /* ---- Team contract (World 2: Corrupted Archive) — see TEAM_PLAN.md ---- */
  /** Bit Flip toggled. `state` is the set that is now solid. */
  'bit:flipped': { state: BitState };
  /** A flip was refused because the player stands inside the incoming blocks. */
  'bit:blocked': { state: BitState };
  /** A Decode Packet letter was picked up. */
  'packet:collected': { letter: string; count: number; total: number };
  /** The player touched a packet out of order. `need` is the letter to get first. */
  'packet:locked': { letter: string; need: string };
  /** A checkpoint terminal became the respawn point (pixel coordinates). */
  'checkpoint:reached': { x: number; y: number };
  /** A Cipher Card was found. `count` of `total` cards are now owned. */
  'card:collected': { levelId: string; count: number; total: number };
  /** The player died (fall, hazard, or crushed). Fired before the restart. */
  'player:died': { levelId: string; x: number; y: number; cause?: DeathCause };
  /** The player took a hit from an enemy and lost a life but kept playing. */
  'player:hurt': { levelId: string; x: number; y: number };
}

/** Result handed to the ResultScene. */
export interface RunResult {
  outcome: 'complete' | 'gameover';
  levelId: string;
  coins: number;
  score: number;
  lives: number;
}
