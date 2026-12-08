import Phaser from 'phaser';
import { GAME } from '@/config/game';

/**
 * The Vault blueprint: a blueprint-style drawing of the Vault door, cut into
 * one vertical strip per Cipher Card. Strips for missing cards stay covered
 * with a "?", so the plan comes together as cards are found.
 */
export function drawVaultBlueprint(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  owned: boolean[],
): Phaser.GameObjects.Container {
  const parts: Phaser.GameObjects.GameObject[] = [];
  const g = scene.add.graphics();
  parts.push(g);

  // Paper and grid.
  g.fillStyle(0x0b2a52, 1).fillRect(0, 0, width, height);
  g.lineStyle(1, 0x2d6fb0, 0.35);
  for (let gx = 0; gx <= width; gx += 10) g.lineBetween(gx, 0, gx, height);
  for (let gy = 0; gy <= height; gy += 10) g.lineBetween(0, gy, width, gy);

  // Vault door: frame, door, hinges, bolts, wheel and spokes.
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.min(width, height) * 0.36;
  g.lineStyle(2, 0x9fe3ff, 0.95);
  g.strokeRect(6, 4, width - 12, height - 8);
  g.strokeRect(14, 9, width - 28, height - 18);
  g.strokeCircle(cx, cy, r);
  g.strokeCircle(cx, cy, r * 0.35);
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i;
    g.lineBetween(cx + Math.cos(a) * r * 0.35, cy + Math.sin(a) * r * 0.35, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.fillStyle(0x9fe3ff, 0.95);
  for (const by of [height * 0.28, height * 0.72]) {
    g.fillRect(8, by - 4, 6, 8); // hinges
    g.fillCircle(width - 22, by, 2.5); // bolts
  }
  g.fillCircle(width - 22, cy, 2.5);

  // Covers for missing strips.
  const strip = width / owned.length;
  owned.forEach((has, i) => {
    if (has) return;
    const cover = scene.add.rectangle(i * strip, 0, strip, height, 0x05080d, 0.92).setOrigin(0);
    const mark = scene.add
      .text(i * strip + strip / 2, height / 2, '?', { fontFamily: GAME.MONO, fontSize: '16px', color: '#3d4f6e' })
      .setOrigin(0.5);
    parts.push(cover, mark);
  });

  // Strip dividers and outline.
  const lines = scene.add.graphics();
  lines.lineStyle(1, 0xffd166, 0.35);
  for (let i = 1; i < owned.length; i += 1) lines.lineBetween(i * strip, 0, i * strip, height);
  lines.lineStyle(2, 0xffd166, 0.8).strokeRect(0, 0, width, height);
  parts.push(lines);

  return scene.add.container(x, y, parts);
}
