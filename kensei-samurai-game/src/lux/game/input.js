// Keyboard and mouse input. Discrete actions are queued with their real timestamp so
// the fixed-step simulation can apply each one at the sub-step it actually happened in.

export function createInput(target) {
  const keys = new Set();
  const queue = [];
  const look = {dx: 0, dy: 0};
  let locked = false;
  let onLockChange = () => {};

  const push = (type, e) => queue.push({type, time: e?.timeStamp ?? performance.now()});

  const keyMap = {
    Space: 'dodge',
    KeyE: 'heavy',
    KeyF: 'guardDown',
    KeyR: 'lock',
    KeyM: 'mute'
  };

  function onKeyDown(e) {
    if (!locked) return;
    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    const a = keyMap[e.code];
    if (a) push(a, e);
  }

  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code === 'KeyF') push('guardUp', e);
  }

  function onMouseDown(e) {
    if (!locked) return;
    e.preventDefault();
    if (e.button === 0) push('light', e);
    else if (e.button === 2) push('guardDown', e);
    else if (e.button === 1) push('lock', e);
  }

  function onMouseUp(e) {
    if (e.button === 2) push('guardUp', e);
  }

  function onMouseMove(e) {
    if (!locked) return;
    look.dx += e.movementX;
    look.dy += e.movementY;
  }

  function onContext(e) {
    e.preventDefault();
  }

  function onPointerLockChange() {
    const root = target.getRootNode();
    const el = root.pointerLockElement ?? document.pointerLockElement;
    locked = el === target;
    if (!locked) {
      keys.clear();
      push('guardUp');
    }
    onLockChange(locked);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  target.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  target.addEventListener('contextmenu', onContext);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  return {
    keys,
    look,
    get locked() {
      return locked;
    },
    set onLockChange(fn) {
      onLockChange = fn;
    },
    requestLock() {
      const p = target.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    },
    releaseLock() {
      if (locked) document.exitPointerLock();
    },
    // Remove and return queued actions that happened at or before `realTime`.
    drain(realTime, out) {
      out.length = 0;
      while (queue.length && queue[0].time <= realTime) out.push(queue.shift());
      return out;
    },
    clear() {
      queue.length = 0;
      look.dx = look.dy = 0;
    },
    axis() {
      const x = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const z = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      return {x, z, sprint: keys.has('ShiftLeft') || keys.has('ShiftRight')};
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      target.removeEventListener('contextmenu', onContext);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    }
  };
}
