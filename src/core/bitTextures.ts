import type Phaser from 'phaser';

/**
 * Runtime-drawn art for Bit Flip blocks. Kept out of `textures.ts` so the
 * entity owner can edit that file without merge conflicts.
 */
export const BIT_TEX = {
  bit0: 'tile-bit0',
  bit1: 'tile-bit1',
} as const;

export const BIT_COLORS = {
  0: { fill: '#14a6d9', light: '#7fe6ff', dark: '#0b5f86', hex: 0x34d1ff },
  1: { fill: '#d63fb8', light: '#ff9cec', dark: '#7a1f68', hex: 0xff4fd8 },
} as const;

function drawBit(ctx: CanvasRenderingContext2D, bit: 0 | 1): void {
  const c = BIT_COLORS[bit];
  ctx.clearRect(0, 0, 32, 32);

  // body
  ctx.fillStyle = c.fill;
  ctx.fillRect(1, 1, 30, 30);
  // bevel
  ctx.fillStyle = c.light;
  ctx.fillRect(1, 1, 30, 3);
  ctx.fillRect(1, 1, 3, 30);
  ctx.fillStyle = c.dark;
  ctx.fillRect(1, 28, 30, 3);
  ctx.fillRect(28, 1, 3, 30);

  // scanlines give it a "digital" read
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 6; y < 28; y += 4) ctx.fillRect(4, y, 24, 1);

  // the bit glyph, drawn as chunky pixels so it stays crisp at any scale
  ctx.fillStyle = '#ffffff';
  if (bit === 0) {
    ctx.fillRect(12, 9, 8, 2);
    ctx.fillRect(12, 21, 8, 2);
    ctx.fillRect(10, 11, 2, 10);
    ctx.fillRect(20, 11, 2, 10);
  } else {
    ctx.fillRect(15, 9, 3, 14);
    ctx.fillRect(12, 11, 3, 2);
    ctx.fillRect(12, 21, 9, 2);
  }
}

export function createBitTextures(scene: Phaser.Scene): void {
  for (const bit of [0, 1] as const) {
    const key = bit === 0 ? BIT_TEX.bit0 : BIT_TEX.bit1;
    if (scene.textures.exists(key)) continue;
    const texture = scene.textures.createCanvas(key, 32, 32);
    if (!texture) continue;
    const ctx = texture.getContext();
    ctx.imageSmoothingEnabled = false;
    drawBit(ctx, bit);
    texture.refresh();
  }
}
