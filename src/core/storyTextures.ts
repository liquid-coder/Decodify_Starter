import type Phaser from 'phaser';
import type { Speaker } from '@/data/story';

/**
 * 16x16 pixel portraits for the story narrators, drawn from text grids so
 * they stay real pixel art (the game runs with `pixelArt: true`, so they
 * scale up crisp). Each character in a grid is one pixel; '.' is empty.
 */

const PALETTE: Record<string, number> = {
  o: 0x0a1024, // outline
  c: 0x34d1ff, // ECHO body
  d: 0x1a7fa8, // ECHO shade
  w: 0xffffff,
  k: 0x05080d,
  y: 0xffd166, // antenna light
  p: 0x8a1f78, // NULL outline / static
  m: 0xff4fd8, // NULL body
  r: 0xff2a4a, // NULL eyes
  g: 0xf2b630, // card gold
};

const ECHO = [
  '........y.......',
  '........o.......',
  '....oooooooo....',
  '...occcccccco...',
  '...ocwwccwwco...',
  '...ocwkccwkco...',
  '...occcccccco...',
  '...occdddddco...',
  '....occcccco....',
  '.....oooooo.....',
  '......oddo......',
  '...oooccccooo...',
  '..ocddccccddco..',
  '..occcwccwccco..',
  '..occcccccccco..',
  '..oooooooooooo..',
];

const NULL = [
  '..p..pppppp..p..',
  '...pmmmmmmmmp...',
  '..pmmmmmmmmmmp..',
  '.pmmkkmmmmkkmmp.',
  '.pmkrrkmmkrrkmp.',
  '.pmmkkmmmmkkmmp.',
  '..pmmmmmmmmmmp..',
  '..pmkmkmkmkmmp..',
  '...pmmmmmmmmp...',
  '....p.mmmm.p....',
  '..p..mmmmmm..p..',
  '.....m.mm.m.....',
  '...pm..mm..mp...',
  '......m..m......',
  '....p......p....',
  '................',
];

const GRIDS: Record<Speaker, string[]> = { echo: ECHO, null: NULL };

/** Cipher Card: a gold keycard with a chip, 12x16. */
const CARD = [
  '.oooooooooo.',
  'oggggggggggo',
  'ogyyyyyyyygo',
  'ogyooooooygo',
  'ogyoccccoygo',
  'ogyocwwcoygo',
  'ogyocwwcoygo',
  'ogyoccccoygo',
  'ogyooooooygo',
  'ogyyyyyyyygo',
  'oggggggggggo',
  'ogokokokokgo',
  'oggggggggggo',
  'ogkkkkkkkkgo',
  'oggggggggggo',
  '.oooooooooo.',
];

export const CARD_TEX = 'cipher-card';

export const PORTRAIT_SIZE = 16;

export function portraitKey(speaker: Speaker): string {
  return `story-portrait-${speaker}`;
}

function drawGrid(scene: Phaser.Scene, key: string, grid: string[]): void {
  if (scene.textures.exists(key)) return;
  const width = grid[0]?.length ?? 0;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  grid.forEach((row, y) => {
    for (let x = 0; x < width; x += 1) {
      const color = PALETTE[row[x] ?? '.'];
      if (color === undefined) continue;
      g.fillStyle(color, 1);
      g.fillRect(x, y, 1, 1);
    }
  });
  g.generateTexture(key, width, grid.length);
  g.destroy();
}

/** Draws the card texture once and returns its key. */
export function createCardTexture(scene: Phaser.Scene): string {
  drawGrid(scene, CARD_TEX, CARD);
  return CARD_TEX;
}

export function createStoryTextures(scene: Phaser.Scene): void {
  createCardTexture(scene);
  for (const speaker of Object.keys(GRIDS) as Speaker[]) {
    drawGrid(scene, portraitKey(speaker), GRIDS[speaker]);
  }
}
