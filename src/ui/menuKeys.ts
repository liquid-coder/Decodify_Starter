import type Phaser from 'phaser';

/**
 * Keyboard for menus.
 *
 * Starter bug this works around: `InputManager` calls `preventDefault()` on
 * arrow keys and Space (so the page does not scroll during play), and
 * Phaser's keyboard plugin skips events that were already default-prevented.
 * Result: `keydown-LEFT`, `keydown-RIGHT` and `keydown-SPACE` never fired in
 * Title or Level Select. Listening on `window` directly is unaffected.
 *
 * The listener is removed automatically when the scene shuts down.
 */
export function onMenuKeys(
  scene: Phaser.Scene,
  handlers: Partial<Record<'left' | 'right' | 'up' | 'down' | 'confirm', () => void>>,
): void {
  if (typeof window === 'undefined') return;

  const map: Record<string, keyof typeof handlers> = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    Space: 'confirm',
  };

  const listener = (event: KeyboardEvent) => {
    if (event.repeat || !scene.scene.isActive()) return;
    const action = map[event.code];
    if (action) handlers[action]?.();
  };

  window.addEventListener('keydown', listener);
  scene.events.once('shutdown', () => window.removeEventListener('keydown', listener));
}
