// Keyboard, mouse and touch driving. Arrows / WASD steer and pedal,
// SHIFT (or K) drifts, SPACE (or J) fires the held item, P pauses, M
// mutes, ENTER starts. Holding a pointer on the left or right side
// steers that way; holding one in the middle is full throttle, so on
// touch screens one thumb can steer while the other holds the gas.
// Two pointers down at once also charge a drift, and a tap in the
// top quarter fires the held item. Clicks are reported so the menus
// can offer real buttons.

export function makeInput(canvas, onAction) {
  const held = {
    up: false, down: false, left: false, right: false,
    drift: false, itemPressed: false,
  };
  const keys = new Set();
  const pointers = new Map(); // pointerId -> {x, y} in canvas pixels

  function refresh() {
    const w = canvas.clientWidth || 1280;
    held.up = keys.has('ArrowUp') || keys.has('KeyW');
    held.down = keys.has('ArrowDown') || keys.has('KeyS');
    held.left = keys.has('ArrowLeft') || keys.has('KeyA');
    held.right = keys.has('ArrowRight') || keys.has('KeyD');
    held.drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK');
    for (const p of pointers.values()) {
      if (p.x < w * 0.4) held.left = true;
      else if (p.x > w * 0.6) held.right = true;
      else held.up = true;
    }
    // Two thumbs down (steer + gas) is the touch drift chord.
    if (pointers.size >= 2 && (held.left || held.right)) held.drift = true;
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
    pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    // A tap in the top quarter is the touch item button.
    const h = canvas.clientHeight || 720;
    if (event.offsetY < h * 0.25 && pointers.size > 1) held.itemPressed = true;
    onAction('click', event);
    refresh();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    refresh();
  });
  const release = (event) => {
    pointers.delete(event.pointerId);
    refresh();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  return {
    held,
    consumeItemPress() {
      const pressed = held.itemPressed;
      held.itemPressed = false;
      return pressed;
    },
  };
}
