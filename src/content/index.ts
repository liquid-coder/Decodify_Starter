import { registerEntity } from '@/core/Registry';
import { Coin } from '@/entities/Coin';
import { Goal } from '@/entities/Goal';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import { OracleNpc } from '@/entities/OracleNpc';
import { Walker } from '@/entities/enemies/Walker';
import { Bug } from '@/entities/enemies/Bug';
import { Checkpoint } from '@/entities/Checkpoint';
import { Firewall } from '@/entities/Firewall';
import { Packet } from '@/entities/Packet';
import { CipherCard } from '@/entities/CipherCard';
import { parseFirewallTiming } from '@/utils/archiveRules';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR GAME LIVES HERE                                            │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * Every object in a level JSON is created by a factory registered below.
 * `"type": "coin"` in JSON -> the coin factory -> `new Coin(...)`.
 *
 * The built-ins are registered first. Add your own in the PARTICIPANT ZONE.
 *
 * The factory receives pixel coordinates (the level loader has already
 * converted the tile position for you).
 */

/* ------------------------------------------------------------ built-ins */

registerEntity('coin', (scene, spec) => new Coin(scene, spec.x, spec.y));

registerEntity('enemy.walker', (scene, spec) => new Walker(scene, spec.x, spec.y));

registerEntity('goal', (scene, spec) => new Goal(scene, spec.x, spec.y));

registerEntity('platform.moving', (scene, spec) => {
  return new MovingPlatform(scene, spec.x, spec.y, {
    dx: Number(spec.dx ?? 0),
    dy: Number(spec.dy ?? 0),
    speed: Number(spec.speed ?? 80),
  });
});

registerEntity('npc.keeper', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Keeper'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    // Optional: `"texture": "npc-smith"` in level JSON after preloading
    // `assets/npc-smith.png`. See docs/CHARACTERS.md.
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

/* ------------------------------------------------- PARTICIPANT ZONE ___ */

// Oracle (Rahat): dialogue written from live run stats by the AI, with an
// offline fallback built from the same stats. `lines` are optional authored
// lines shown until the player has died at least once.
registerEntity('npc.oracle', (scene, spec) => {
  return new OracleNpc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Oracle'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

// TODO(workshop): register your NPC here (challenge 1).
// ---- Corrupted Archive entities (Fardeen) ------------------------------
// Bug: patrols, then glitches and blinks up to 3 tiles toward the player.
registerEntity('enemy.bug', (scene, spec) => {
  const range = Number(spec.range ?? 5);
  return new Bug(scene, spec.x, spec.y, Number.isFinite(range) ? range : 5);
});

// Firewall: timed laser. `length` tiles, `vertical`, `onMs`, `offMs`, `offsetMs`, `warnMs`.
registerEntity('hazard.firewall', (scene, spec) => {
  const length = Number(spec.length ?? 3);
  return new Firewall(scene, spec.x, spec.y, {
    ...parseFirewallTiming(spec),
    length: Number.isFinite(length) ? length : 3,
    vertical: spec.vertical === true,
  });
});

// Decode Packet: lettered pickup; all packets in a level = +500 bonus.
registerEntity('pickup.packet', (scene, spec) => {
  return new Packet(scene, spec.x, spec.y, String(spec.letter ?? '?'));
});

// Checkpoint terminal: respawn point (keeps your Bit Flip state).
registerEntity('checkpoint', (scene, spec) => new Checkpoint(scene, spec.x, spec.y));

// Cipher Card: one hidden per level; all five open the Vault (true ending).
registerEntity('pickup.card', (scene, spec) => new CipherCard(scene, spec.x, spec.y));

// TODO(workshop): register your enemy here (challenge 2).
// TODO(workshop): register your collectible here (challenge 6).
//
// One line each. The walkthroughs are in docs/CHALLENGES.md.
//
// Pattern:
//   import { MyThing } from '@/entities/MyThing';
//   registerEntity('my.thing', (scene, spec) => new MyThing(scene, spec.x, spec.y));

/**
 * A second NPC type. Copy this pattern for your own characters.
 *
 *   import { Npc } from '@/entities/Npc';
import { OracleNpc } from '@/entities/OracleNpc';
 *
 *   registerEntity('npc.smith', (scene, spec) =>
 *     new Npc(scene, spec.x, spec.y, {
 *       name: 'Smith',
 *       lines: ['I fix things.', 'Mostly things I broke.'],
 *     }),
 *   );
 *
 * Then in any level JSON:
 *
 *   { "type": "npc.smith", "x": 12, "y": 13 }
 */

/**
 * Your first enemy. Copy `Walker` (src/entities/enemies/Walker.ts) to a new
 * file, change how it moves, then register it here.
 *
 *   import { MySlime } from '@/entities/enemies/MySlime';
 *   registerEntity('enemy.slime', (scene, spec) => new MySlime(scene, spec.x, spec.y));
 */

// Nothing else needed: importing this file runs the registrations.
