// Keyboard and mouse driving. Arrows / WASD steer and pedal, SHIFT (or
// K) drifts, SPACE (or J) fires the held item, P pauses, M mutes,
// ENTER starts. Holding the mouse on the left or right third steers
// that way; holding it in the middle is full throttle. Clicks are
// reported so the menus can offer real buttons.

export function makeInput(canvas, onAction) {
  const held = {
    up: false, down: false, left: false, right: false,
    drift: false, itemPressed: false,
  };
  const keys = new Set();
  const mouse = { down: false, x: 0 };

  function refresh() {
    const w = canvas.clientWidth || 1280;
    held.up = keys.has('ArrowUp') || keys.has('KeyW');
    held.down = keys.has('ArrowDown') || keys.has('KeyS');
    held.left = keys.has('ArrowLeft') || keys.has('KeyA');
    held.right = keys.has('ArrowRight') || keys.has('KeyD');
    held.drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK');
    if (mouse.down) {
      if (mouse.x < w * 0.4) held.left = true;
      else if (mouse.x > w * 0.6) held.right = true;
      else held.up = true;
    }
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'KeyJ') held.itemPressed = true;
    if (event.code === 'Enter') onAction('start');
    if (event.code === 'KeyP' || event.code === 'Escape') onAction('pause');
    if (event.code === 'KeyM') onAction('mute');
    if (event.code === 'KeyR') onAction('restart');
    refresh();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    refresh();
  });

  canvas.addEventListener('pointerdown', (event) => {
    mouse.down = true;
    mouse.x = event.offsetX;
    onAction('click', event);
    refresh();
  });
  canvas.addEventListener('pointermove', (event) => {
    mouse.x = event.offsetX;
    if (mouse.down) refresh();
  });
  window.addEventListener('pointerup', () => {
    mouse.down = false;
    refresh();
  });

  return {
    held,
    consumeItemPress() {
      const pressed = held.itemPressed;
      held.itemPressed = false;
      return pressed;
    },
  };
}
