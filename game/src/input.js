// Keyboard and pointer input for the canvas. The toolbar (DOM buttons) owns
// tool selection too; this module owns the pointer itself: grabbing and
// throwing bodies, drag-to-place planks, two-click springs and ropes, and
// clicking to spawn or erase. Keys: 1-9/0 tools, Space pause, R reset,
// C clear, G gravity, L launch, M mute, Ctrl/⌘+Z undo, T slow motion.
import { TOOLS } from './config.js';

const TOOL_KEYS = {};
for (const t of TOOLS) TOOL_KEYS[t.key] = t.id;

export function createInput(canvas, toField, actions) {
  let tool = 'grab';
  const mouse = { x: 640, y: 360, down: false, inside: false };
  let plankDrag = null; // {x1, y1, x2, y2}
  let linkPending = null; // {tool, body, x, y}

  function setTool(id) {
    if (!TOOLS.some((t) => t.id === id)) return;
    tool = id;
    plankDrag = null;
    linkPending = null;
    if (actions.onTool) actions.onTool(id);
  }

  function fieldPos(event) {
    const rect = canvas.getBoundingClientRect();
    return toField(event.clientX - rect.left, event.clientY - rect.top);
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (actions.unlockAudio) actions.unlockAudio();
    canvas.setPointerCapture(event.pointerId);
    const p = fieldPos(event);
    mouse.x = p.x; mouse.y = p.y; mouse.down = true; mouse.inside = true;
    if (tool === 'grab') {
      const body = actions.bodyAt(p.x, p.y);
      if (body) actions.grab(body, p.x, p.y);
    } else if (tool === 'plank') {
      plankDrag = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else if (tool === 'spring' || tool === 'rope') {
      const body = actions.bodyAt(p.x, p.y);
      if (!linkPending) {
        linkPending = { tool, body, x: p.x, y: p.y };
        if (actions.onLinkStart) actions.onLinkStart(tool, p.x, p.y, !!body);
      } else {
        actions.makeLink(linkPending.tool, linkPending, { body, x: p.x, y: p.y });
        linkPending = null;
      }
    } else if (tool === 'erase') {
      actions.eraseAt(p.x, p.y);
    } else {
      actions.spawn(tool, p.x, p.y);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = fieldPos(event);
    mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
    if (plankDrag) { plankDrag.x2 = p.x; plankDrag.y2 = p.y; }
    actions.moveGrab(p.x, p.y);
  });

  function endPointer(event) {
    mouse.down = false;
    if (plankDrag) {
      actions.spawnPlank(plankDrag.x1, plankDrag.y1, plankDrag.x2, plankDrag.y2);
      plankDrag = null;
    }
    actions.releaseGrab();
    if (event && event.pointerId !== undefined) {
      try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    }
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { mouse.inside = false; });

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    if (TOOL_KEYS[event.code.replace('Digit', '').replace('Numpad', '')] && !event.repeat) {
      setTool(TOOL_KEYS[event.code.replace('Digit', '').replace('Numpad', '')]);
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Space') { event.preventDefault(); if (actions.onPause) actions.onPause(); }
    else if (event.code === 'KeyR') { if (actions.onReset) actions.onReset(); }
    else if (event.code === 'KeyC') { if (actions.onClear) actions.onClear(); }
    else if (event.code === 'KeyG') { if (actions.onGravity) actions.onGravity(); }
    else if (event.code === 'KeyL') { if (actions.onLaunch) actions.onLaunch(); }
    else if (event.code === 'KeyM') { if (actions.onMute) actions.onMute(); }
    else if (event.code === 'KeyZ' && (event.ctrlKey || event.metaKey)) { if (actions.onUndo) actions.onUndo(); }
    else if (event.code === 'KeyT') { if (actions.onSlowMo) actions.onSlowMo(); }
    else if (event.code === 'Escape') { linkPending = null; plankDrag = null; }
  });
  window.addEventListener('blur', () => { actions.releaseGrab(); mouse.down = false; });

  return {
    get tool() { return tool; },
    setTool,
    get mouse() { return mouse; },
    get plankDrag() { return plankDrag; },
    get linkPending() { return linkPending; },
  };
}
