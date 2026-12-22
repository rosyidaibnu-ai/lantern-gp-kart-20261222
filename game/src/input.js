// Keyboard and mouse input. Arrows / WASD drive, SHIFT drifts, SPACE uses the
// item, P pauses, M mutes, ENTER starts. Holding the mouse left/right of the
// kart steers too, and clicking buttons is handled by the HUD hit boxes.
export function makeInput(canvas, onAction) {
  const input = { up: false, down: false, left: false, right: false, drift: false, useItem: false };
  const keys = {};
  const mouse = { down: false, x: 0 };

  function refresh() {
    input.up = !!(keys.ArrowUp || keys.KeyW);
    input.down = !!(keys.ArrowDown || keys.KeyS);
    input.left = !!(keys.ArrowLeft || keys.KeyA) || (mouse.down && mouse.x < canvas.clientWidth * 0.42);
    input.right = !!(keys.ArrowRight || keys.KeyD) || (mouse.down && mouse.x > canvas.clientWidth * 0.58);
    input.drift = !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyK);
    if (mouse.down && mouse.x >= canvas.clientWidth * 0.42 && mouse.x <= canvas.clientWidth * 0.58) input.up = true;
  }

  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'KeyJ') input.useItem = true;
    if (e.code === 'Enter') onAction('start');
    if (e.code === 'KeyP' || e.code === 'Escape') onAction('pause');
    if (e.code === 'KeyM') onAction('mute');
    if (e.code === 'KeyR') onAction('restart');
    refresh();
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; refresh(); });

  canvas.addEventListener('pointerdown', e => {
    mouse.down = true; mouse.x = e.clientX;
    onAction('click', e);
    refresh();
  });
  canvas.addEventListener('pointermove', e => { mouse.x = e.clientX; if (mouse.down) refresh(); });
  window.addEventListener('pointerup', () => { mouse.down = false; refresh(); });

  return {
    input,
    consumeUseItem() { const v = input.useItem; input.useItem = false; return v; },
  };
}
