import type Phaser from 'phaser';

/**
 * Runtime-drawn art for the Corrupted Archive entities (Bug, Firewall,
 * Decode Packet, Checkpoint). Every entity calls `createArchiveTextures`
 * in its constructor; it is idempotent, so no preload change is needed.
 */
export const ARCHIVE_TEX = {
  bug: 'arc-bug',
  packet: 'arc-packet',
  checkpoint: 'arc-checkpoint',
  firewallNode: 'arc-firewall-node',
} as const;

type Ctx = CanvasRenderingContext2D;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, w, h);
  if (!texture) return;
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  texture.refresh();
}

function px(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Two 32×32 frames: a glitchy beetle made of corrupted pixels. */
function drawBug(ctx: Ctx): void {
  ctx.clearRect(0, 0, 64, 32);
  const frame = (ox: number, legShift: number, glitch: number) => {
    // shell
    px(ctx, '#1f8f4e', ox + 7, 12, 18, 13);
    px(ctx, '#2fe39a', ox + 8, 12, 16, 4);
    px(ctx, '#167040', ox + 15, 13, 2, 12); // shell seam
    // corrupted pixels sliding off the shell
    px(ctx, '#2fe39a', ox + 4 + glitch, 15, 3, 2);
    px(ctx, '#ff4fd8', ox + 25 - glitch, 18, 3, 2);
    px(ctx, '#34d1ff', ox + 6, 21 + (glitch > 0 ? 1 : 0), 2, 2);
    // head + eyes
    px(ctx, '#0f3b25', ox + 9, 8, 14, 5);
    px(ctx, '#ff3355', ox + 11, 9, 3, 3);
    px(ctx, '#ff3355', ox + 18, 9, 3, 3);
    px(ctx, '#ffffff', ox + 12, 9, 1, 1);
    px(ctx, '#ffffff', ox + 19, 9, 1, 1);
    // antennae
    px(ctx, '#2fe39a', ox + 10, 4, 1, 4);
    px(ctx, '#2fe39a', ox + 21, 4, 1, 4);
    // legs
    for (let i = 0; i < 3; i++) {
      const lx = ox + 8 + i * 6 + (i % 2 === 0 ? legShift : -legShift);
      px(ctx, '#0f3b25', lx, 25, 2, 5);
      px(ctx, '#0f3b25', lx + 2, 29, 2, 1);
    }
  };
  frame(0, 1, 0);
  frame(32, -1, 2);
}

/** A data shard: rotated square with a bright core. The letter is a Text object. */
function drawPacket(ctx: Ctx): void {
  ctx.clearRect(0, 0, 28, 28);
  ctx.save();
  ctx.translate(14, 14);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#0b5f86';
  ctx.fillRect(-9, -9, 18, 18);
  ctx.fillStyle = '#34d1ff';
  ctx.fillRect(-8, -8, 16, 16);
  ctx.fillStyle = '#0a1024';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();
  px(ctx, '#7fe6ff', 13, 2, 2, 2);
  px(ctx, '#7fe6ff', 13, 24, 2, 2);
}

/** Two 32×48 frames: an archive terminal, idle (red) and active (green). */
function drawCheckpoint(ctx: Ctx): void {
  ctx.clearRect(0, 0, 64, 48);
  const frame = (ox: number, active: boolean) => {
    const glow = active ? '#2fe39a' : '#ff5c7a';
    // stand
    px(ctx, '#39445c', ox + 13, 30, 6, 16);
    px(ctx, '#252d3f', ox + 8, 44, 16, 4);
    // monitor
    px(ctx, '#252d3f', ox + 4, 6, 24, 24);
    px(ctx, '#4b5873', ox + 4, 6, 24, 2);
    px(ctx, '#0a1024', ox + 7, 9, 18, 15);
    // screen content
    if (active) {
      px(ctx, glow, ox + 9, 12, 10, 2);
      px(ctx, glow, ox + 9, 16, 14, 2);
      px(ctx, glow, ox + 9, 20, 6, 2);
    } else {
      px(ctx, glow, ox + 14, 12, 4, 7);
      px(ctx, glow, ox + 14, 20, 4, 2);
    }
    // status lamp
    px(ctx, glow, ox + 21, 26, 4, 2);
    // antenna
    px(ctx, '#4b5873', ox + 15, 1, 2, 5);
    px(ctx, glow, ox + 14, 0, 4, 2);
  };
  frame(0, false);
  frame(32, true);
}

/** Emitter node at each end of a firewall beam. */
function drawFirewallNode(ctx: Ctx): void {
  ctx.clearRect(0, 0, 20, 20);
  px(ctx, '#252d3f', 2, 2, 16, 16);
  px(ctx, '#4b5873', 2, 2, 16, 2);
  px(ctx, '#ff3355', 6, 6, 8, 8);
  px(ctx, '#ffb3c0', 8, 8, 3, 3);
}

function addFrames(scene: Phaser.Scene, key: string, count: number, w: number, h: number): void {
  const texture = scene.textures.get(key);
  if (texture.frameTotal > 1) return;
  for (let i = 0; i < count; i++) texture.add(i, 0, i * w, 0, w, h);
}

export function createArchiveTextures(scene: Phaser.Scene): void {
  make(scene, ARCHIVE_TEX.bug, 64, 32, drawBug);
  make(scene, ARCHIVE_TEX.packet, 28, 28, drawPacket);
  make(scene, ARCHIVE_TEX.checkpoint, 64, 48, drawCheckpoint);
  make(scene, ARCHIVE_TEX.firewallNode, 20, 20, drawFirewallNode);
  addFrames(scene, ARCHIVE_TEX.bug, 2, 32, 32);
  addFrames(scene, ARCHIVE_TEX.checkpoint, 2, 32, 48);

  if (!scene.anims.exists('bug-crawl')) {
    scene.anims.create({
      key: 'bug-crawl',
      frames: [
        { key: ARCHIVE_TEX.bug, frame: 0 },
        { key: ARCHIVE_TEX.bug, frame: 1 },
      ],
      frameRate: 8,
      repeat: -1,
    });
  }
}

/**
 * Make sure the archive textures exist, then return `key`. Lets a subclass
 * build its texture inside the `super(...)` call, before `this` exists.
 */
export function archiveTexture(scene: Phaser.Scene, key: string): string {
  createArchiveTextures(scene);
  return key;
}
