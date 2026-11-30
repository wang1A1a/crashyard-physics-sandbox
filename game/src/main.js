// Boot and the one loop: input every frame, the world advances in fixed
// 1/60 s steps, the renderer paints what is there. Screens: title, play,
// paused. ?seed=N fixes the random pattern. ?shot=start|play|collapse|goal
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { CHALLENGES, GRAVITY_MODES, STEP, TOOLS } from './config.js';
import { createGame } from './world.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { makeCircle, makeStaticRect } from './physics.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const scoreEl = document.getElementById('score');
const starsEl = document.getElementById('stars');
const challengeEl = document.getElementById('challenge-name');
const toolHintEl = document.getElementById('tool-hint');
const toolbarEl = document.getElementById('toolbar');
const tabsEl = document.getElementById('challenge-tabs');
const gravityEl = document.getElementById('gravity-label');

const game = createGame(seed);
window.__game = game; // Debug/test hook: the automated tests drive the game through this.
const renderer = createRenderer(canvas);
const audio = createAudio();
game.onSounds({
  impact: (s) => audio.thud(s),
  explode: () => audio.boom(),
  star: () => audio.star(),
  win: () => audio.win(),
  crack: () => audio.crack(),
});

let screen = SCREEN_TITLE;
let gravityIndex = 1; // Earth
let best = 0;
let timeScale = 1; // 1 = normal, 0.25 = slow motion (KeyT / slow-mo button).
window.__getTimeScale = () => timeScale; // Test hook.

function announce(message) { status.textContent = message; }

function updateHud() {
  const s = game.state;
  scoreEl.textContent = `Score 分数 ${s.score}`;
  starsEl.textContent = `★ ${s.stars}/${s.starsTotal}`;
  gravityEl.textContent = GRAVITY_MODES[gravityIndex].label;
  document.getElementById('btn-pause').textContent = s.paused ? '▶ Resume 继续' : '⏸ Pause 暂停';
  document.getElementById('btn-slowmo').textContent = timeScale === 1 ? '🐢 Slow-mo' : '▶ 1× Normal';
  for (const btn of toolbarEl.querySelectorAll('button')) {
    btn.classList.toggle('active', btn.dataset.tool === input.tool);
  }
  for (const btn of tabsEl.querySelectorAll('button')) {
    btn.classList.toggle('active', btn.dataset.challenge === s.challenge);
  }
}

function startGame() {
  screen = SCREEN_PLAY;
  game.state.paused = false;
  announce('Playing. Build, throw, knock things down!');
  updateHud();
}

function togglePause() {
  if (screen === SCREEN_TITLE) { startGame(); return; }
  game.state.paused = !game.state.paused;
  screen = game.state.paused ? SCREEN_PAUSED : SCREEN_PLAY;
  announce(game.state.paused ? 'Paused.' : 'Playing.');
  updateHud();
}

function cycleGravity() {
  gravityIndex = (gravityIndex + 1) % GRAVITY_MODES.length;
  game.physics.setGravityScale(GRAVITY_MODES[gravityIndex].scale);
  game.showMessage(`Gravity: ${GRAVITY_MODES[gravityIndex].label}`, 2);
  updateHud();
}

function toggleSlowMo() {
  timeScale = timeScale === 1 ? 0.25 : 1;
  game.showMessage(timeScale === 0.25 ? 'Slow motion 0.25× — watch it fall!' : 'Back to normal speed 1×', 2);
  updateHud();
}

function loadChallenge(id) {
  game.loadChallenge(id);
  screen = SCREEN_PLAY;
  game.state.paused = false;
  announce(`${id} challenge. ${game.state.hint}`);
  updateHud();
}

function localAnchor(body, x, y) {
  if (!body) return null;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = x - body.x;
  const dy = y - body.y;
  return { body, lx: dx * c - dy * s, ly: dx * s + dy * c };
}

function pegAnchor(x, y) {
  const peg = makeStaticRect(x, y, 12, 12, { material: 'stone', color: '#5d7086' });
  peg.label = 'peg';
  game.physics.addBody(peg);
  return { body: peg, lx: 0, ly: 0 };
}

const input = createInput(canvas, (cx, cy) => renderer.toField(cx, cy), {
  unlockAudio: () => audio.unlock(),
  onTool: (id) => {
    const t = TOOLS.find((o) => o.id === id);
    toolHintEl.textContent = t ? `${t.label} — ${t.hint}` : '';
    updateHud();
  },
  bodyAt: (x, y) => game.physics.bodyAt(x, y),
  grab: (body, x, y) => {
    if (screen !== SCREEN_PLAY) { startGame(); return; }
    game.physics.grab(body, x, y);
  },
  moveGrab: (x, y) => game.physics.moveGrab(x, y),
  releaseGrab: () => game.physics.releaseGrab(),
  spawn: (tool, x, y) => {
    if (screen !== SCREEN_PLAY) { startGame(); return; }
    game.snapshot();
    const px = Math.max(30, Math.min(1250, x));
    const py = Math.max(80, Math.min(600, y));
    if (tool === 'ball') game.spawnBall(px, py);
    else if (tool === 'box') game.spawnBox(px, py);
    else if (tool === 'wheel') game.spawnWheel(px, py);
    else if (tool === 'bomb') game.spawnBomb(px, py);
    else if (tool === 'rocket') { game.spawnRocket(px, py); audio.launch(); }
    audio.spawn();
    updateHud();
  },
  spawnPlank: (x1, y1, x2, y2) => {
    if (screen !== SCREEN_PLAY) return;
    game.snapshot();
    const b = game.spawnPlank(x1, y1, x2, y2);
    if (b) { audio.clack(); updateHud(); }
  },
  eraseAt: (x, y) => {
    if (screen !== SCREEN_PLAY) { startGame(); return; }
    const body = game.physics.bodyAt(x, y);
    if (body && !body.isStatic) {
      game.snapshot();
      game.physics.removeBody(body);
      game.particles.dust(x, y, 200);
      audio.click();
    }
  },
  onLinkStart: (tool, x, y, hasBody) => {
    toolHintEl.textContent = hasBody
      ? `${tool === 'spring' ? 'Spring 弹簧' : 'Rope 绳索'}: now click a second body`
      : `${tool === 'spring' ? 'Spring 弹簧' : 'Rope 绳索'}: first click missed a body — click a body first`;
  },
  makeLink: (tool, from, to) => {
    game.snapshot();
    const a = from.body ? localAnchor(from.body, from.x, from.y) : pegAnchor(from.x, from.y);
    const b = to.body ? localAnchor(to.body, to.x, to.y) : pegAnchor(to.x, to.y);
    const rest = Math.hypot(to.x - from.x, to.y - from.y);
    game.physics.addConstraint(tool, a.body, b.body, a.lx, a.ly, b.lx, b.ly, Math.max(20, rest), 0.6);
    audio.clack();
    toolHintEl.textContent = `${tool === 'spring' ? 'Spring 弹簧' : 'Rope 绳索'} linked!`;
  },
  onPause: togglePause,
  onReset: () => { game.snapshot(); game.reset(); screen = SCREEN_PLAY; game.state.paused = false; updateHud(); },
  onClear: () => { game.snapshot(); game.clearField(); updateHud(); },
  onUndo: () => { game.undo(); updateHud(); },
  onSlowMo: toggleSlowMo,
  onGravity: cycleGravity,
  onLaunch: () => { if (game.launchCargo()) audio.launch(); updateHud(); },
  onMute: () => {
    const muted = audio.toggleMute();
    document.getElementById('btn-mute').textContent = muted ? '🔇 Muted 已静音' : '🔊 Sound 声音';
  },
});

// ---- DOM toolbar and buttons (built from the same tool list) ----
for (const t of TOOLS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.tool = t.id;
  btn.title = `${t.label} (${t.key}) — ${t.hint}`;
  btn.textContent = `${t.key} ${t.label}`;
  btn.addEventListener('click', () => { audio.unlock(); audio.click(); input.setTool(t.id); });
  toolbarEl.appendChild(btn);
}
for (const c of CHALLENGES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.challenge = c.id;
  btn.textContent = c.label;
  btn.addEventListener('click', () => { audio.unlock(); audio.click(); loadChallenge(c.id); });
  tabsEl.appendChild(btn);
}
document.getElementById('btn-pause').addEventListener('click', () => { audio.unlock(); togglePause(); });
document.getElementById('btn-reset').addEventListener('click', () => { audio.click(); game.snapshot(); game.reset(); screen = SCREEN_PLAY; game.state.paused = false; updateHud(); });
document.getElementById('btn-clear').addEventListener('click', () => { audio.click(); game.snapshot(); game.clearField(); updateHud(); });
document.getElementById('btn-undo').addEventListener('click', () => { audio.click(); game.undo(); updateHud(); });
document.getElementById('btn-slowmo').addEventListener('click', () => { audio.unlock(); toggleSlowMo(); });
document.getElementById('btn-launch').addEventListener('click', () => { audio.unlock(); if (game.launchCargo()) audio.launch(); updateHud(); });
document.getElementById('btn-gravity').addEventListener('click', () => { audio.click(); cycleGravity(); });
document.getElementById('btn-mute').addEventListener('click', () => {
  const muted = audio.toggleMute();
  document.getElementById('btn-mute').textContent = muted ? '🔇 Muted 已静音' : '🔊 Sound 声音';
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === SCREEN_PLAY) togglePause();
});

function runShot(name) {
  const scene = stageShot(name, game);
  screen = scene.screen;
  updateHud();
  let painted = 0;
  function paint() {
    renderer.draw(game, input, screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  announce('Crashyard. Click or press Space to play.');

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME) * timeScale;
    last = now;
    if (screen === SCREEN_PLAY || screen === SCREEN_TITLE) {
      while (accumulator >= STEP && (screen === SCREEN_PLAY || screen === SCREEN_TITLE)) {
        game.step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (game.state.score > best) best = game.state.score;
    renderer.draw(game, input, screen);
    // HUD numbers change rarely; updating text every frame is cheap enough here
    // and keeps the score honest while a tower is collapsing.
    scoreEl.textContent = `Score 分数 ${game.state.score}`;
    starsEl.textContent = `★ ${game.state.stars}/${game.state.starsTotal}`;
  }
  updateHud();
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
