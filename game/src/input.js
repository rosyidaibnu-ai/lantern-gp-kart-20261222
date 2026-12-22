// Driving inputs, three ways: keyboard (arrows/WASD, SHIFT drift,
// SPACE item, P pause, M mute, R restart, ENTER start), pointer
// (hold left or right of the kart to steer, centre to floor it; two
// thumbs down drifts, a top-of-screen tap fires the item), and a
// gamepad if one is plugged in (left stick steers, triggers pedal,
// bumpers drift and fire). Clicks are reported so menus get buttons.

export function makeInput(canvas, onAction) {
  const held = {
    up: false, down: false, left: false, right: false,
    drift: false, itemPressed: false, steerAxis: 0,
  };
  const keys = new Set();
  const pointers = new Map(); // pointerId -> {x, y} in canvas pixels
  let padItemWasDown = false;
  let padStartWasDown = false;

  function refreshFromKeysAndPointers() {
    const w = canvas.clientWidth || 1280;
    held.up = keys.has('ArrowUp') || keys.has('KeyW');
    held.down = keys.has('ArrowDown') || keys.has('KeyS');
    held.left = keys.has('ArrowLeft') || keys.has('KeyA');
    held.right = keys.has('ArrowRight') || keys.has('KeyD');
    held.drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK');
    held.steerAxis = (held.right ? 1 : 0) - (held.left ? 1 : 0);
    for (const p of pointers.values()) {
      if (p.x < w * 0.4) { held.left = true; held.steerAxis = -1; }
      else if (p.x > w * 0.6) { held.right = true; held.steerAxis = 1; }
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
    refreshFromKeysAndPointers();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    refreshFromKeysAndPointers();
  });
  // Losing focus mid-corner should not leave the gas pinned.
  window.addEventListener('blur', () => {
    keys.clear();
    pointers.clear();
    refreshFromKeysAndPointers();
  });

  canvas.addEventListener('pointerdown', (event) => {
    pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    const h = canvas.clientHeight || 720;
    if (event.offsetY < h * 0.25 && pointers.size > 1) held.itemPressed = true;
    onAction('click', event);
    refreshFromKeysAndPointers();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    refreshFromKeysAndPointers();
  });
  const releasePointer = (event) => {
    pointers.delete(event.pointerId);
    refreshFromKeysAndPointers();
  };
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);

  // Polled once per simulation step by the boot loop; folds any
  // connected gamepad into the same held-state the keyboard writes.
  function pollGamepad() {
    refreshFromKeysAndPointers();
    if (!navigator.getGamepads) return;
    let pad = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) { pad = candidate; break; }
    }
    if (!pad) return;
    const axis = pad.axes[0] || 0;
    if (Math.abs(axis) > 0.18) {
      held.steerAxis = axis;
      held.left = axis < -0.18;
      held.right = axis > 0.18;
    }
    const button = (i) => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
    if (button(7) || button(0)) held.up = true;        // RT or A: gas
    if (button(6) || button(1)) held.down = true;      // LT or B: brake
    if (button(4) || button(5)) held.drift = true;     // bumpers: drift
    const itemDown = button(2) || button(3);           // X or Y: item
    if (itemDown && !padItemWasDown) held.itemPressed = true;
    padItemWasDown = itemDown;
    const startDown = button(9);
    if (startDown && !padStartWasDown) onAction('start');
    padStartWasDown = startDown;
  }

  return {
    held,
    pollGamepad,
    consumeItemPress() {
      const pressed = held.itemPressed;
      held.itemPressed = false;
      return pressed;
    },
  };
}
