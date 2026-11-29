// Crashyard's game state: score, challenge progress, spawning, and the rules
// that turn physics events into points. No drawing and no DOM in here —
// main.js wires this to the renderer and the toolbar.
import { FIELD, STEP } from './config.js';
import { createPhysics, makeCircle, makeRect, EVENT_EXPLODE } from './physics.js';
import { createParticles } from './particles.js';
import { createRandom } from './random.js';
import { buildChallenge } from './levels.js';

export const EVENT_NONE = 0;

export function createGame(randomSeed = 1) {
  const random = createRandom(randomSeed);
  const particles = createParticles(random);
  let impactSound = null;
  let explodeSound = null;
  let starSound = null;
  let winSound = null;

  const physics = createPhysics(
    (body, strength, x, y) => {
      if (strength > 300) particles.dust(x, y, strength);
      if (strength > 500) particles.sparks(x, y);
      if (impactSound) impactSound(strength);
    },
    (x, y) => {
      particles.explosion(x, y);
      if (explodeSound) explodeSound();
    },
  );

  const state = {
    challenge: 'free',
    score: 0,
    stars: 0,
    starsTotal: 0,
    ballsUsed: 0,
    planksUsed: 0,
    elapsed: 0,
    paused: false,
    complete: false,
    completeText: '',
    message: '',
    messageTimer: 0,
    goal: null,
    hint: '',
    launched: false,
    best: 0,
  };

  function showMessage(text, seconds = 3) {
    state.message = text;
    state.messageTimer = seconds;
  }

  function addScore(points, x, y, text) {
    state.score += points;
    if (x !== undefined) particles.popup(x, y, text ?? `+${points}`);
  }

  function loadChallenge(id) {
    state.challenge = id;
    state.stars = 0;
    state.starsTotal = 0;
    state.ballsUsed = 0;
    state.planksUsed = 0;
    state.elapsed = 0;
    state.complete = false;
    state.completeText = '';
    state.launched = false;
    const info = buildChallenge(physics, id);
    state.starsTotal = info.targets;
    state.goal = info.goal;
    state.hint = info.hint;
    showMessage(info.hint, 4);
  }

  function spawnBall(x, y) {
    const colors = ['#e5534b', '#4fc3f7', '#7ee081', '#ff8fd1'];
    const b = makeCircle(x, y, 20 + random() * 8, {
      material: 'rubber', color: colors[Math.floor(random() * colors.length)],
      restitution: 0.62, friction: 0.4,
    });
    physics.addBody(b);
    state.ballsUsed += 1;
    return b;
  }

  function spawnBox(x, y) {
    const size = 46 + random() * 14;
    const b = makeRect(x, y, size, size, { material: 'crate', color: '#d9a05b', density: 0.9 });
    physics.addBody(b);
    return b;
  }

  function spawnWheel(x, y) {
    const b = makeCircle(x, y, 26, { material: 'wheel', color: '#5d7086', restitution: 0.2, friction: 0.9, density: 1.2 });
    b.label = 'wheel';
    physics.addBody(b);
    return b;
  }

  function spawnBomb(x, y) {
    const b = makeCircle(x, y, 17, {
      material: 'bomb', color: '#2b2f36', restitution: 0.3, friction: 0.5, bomb: true, fuse: 1.5,
    });
    b.label = 'bomb';
    physics.addBody(b);
    return b;
  }

  function spawnRocket(x, y) {
    const b = makeCircle(x, y, 18, {
      material: 'rocket', color: '#e8eef4', restitution: 0.25, friction: 0.4, rocket: true, burn: 3,
    });
    b.label = 'rocket';
    physics.addBody(b);
    return b;
  }

  function spawnPlank(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 24) return null;
    const clamped = Math.min(len, 280);
    const angle = Math.atan2(dy, dx);
    const cx = x1 + (Math.cos(angle) * clamped) / 2;
    const cy = y1 + (Math.sin(angle) * clamped) / 2;
    const b = makeRect(cx, cy, clamped, 10, { material: 'wood', color: '#c98f4e', density: 0.7, angle });
    physics.addBody(b);
    state.planksUsed += 1;
    return b;
  }

  function launchCargo() {
    if (state.challenge !== 'bridge') return false;
    const cargo = physics.bodies.find((b) => b.isCargo && !b.dead);
    if (!cargo) return false;
    cargo.vx = 320;
    cargo.vy = -60;
    cargo.sleep = 0;
    state.launched = true;
    showMessage('Cargo rolling! Keep the bridge up!', 2.5);
    return true;
  }

  function reset() {
    loadChallenge(state.challenge);
  }

  function clearField() {
    physics.clearDynamic();
    state.stars = 0;
    state.complete = false;
    state.completeText = '';
    showMessage('Cleared — build something new!', 2);
  }

  /** One fixed step: physics, particles, scoring checks, fallen-body cleanup. */
  function step() {
    if (state.paused) { particles.step(STEP); return; }
    state.elapsed += STEP;
    if (state.messageTimer > 0) state.messageTimer -= STEP;
    const events = [];
    physics.step(STEP, events);
    for (const e of events) {
      if (e.type === EVENT_EXPLODE) addScore(0, e.x, e.y, 'BOOM!');
    }
    particles.step(STEP);
    // Stars knocked to the ground count, once each.
    for (const b of physics.bodies) {
      if (b.isTarget && !b.targetCounted && b.y > FIELD.groundY - 44) {
        b.targetCounted = true;
        state.stars += 1;
        addScore(100, b.x, b.y - 30, '+100 STAR!');
        particles.starBurst(b.x, b.y);
        if (starSound) starSound();
        // Only the knockdown challenge is won by stars; the bridge is won
        // at the flag, and free play has no win state.
        if (state.stars >= state.starsTotal && !state.complete && state.challenge === 'knockdown') {
          state.complete = true;
          state.completeText = `All ${state.starsTotal} stars down! Tower demolished!`;
          addScore(150, b.x, b.y - 70, '+150 BONUS');
          if (winSound) winSound();
        } else if (state.challenge === 'free' && state.stars >= state.starsTotal) {
          showMessage('All stars down! Build a tower and do it again!', 3);
        }
      }
      // Bodies that fall into the bridge gap (or off the world) are removed.
      if (b.y > FIELD.height + 90) {
        if (b.isCargo) {
          showMessage('Cargo lost in the gap! Press R to retry the bridge.', 3.5);
          state.launched = false;
        }
        b.dead = true;
      }
      // Fast balls leave a faint trail.
      if (b.kind === 'circle' && Math.hypot(b.vx, b.vy) > 520) {
        particles.trail(b.x, b.y, b.color);
      }
      // Rocket flame.
      if (b.rocket && b.burn > 0) {
        particles.spawn(b.x, b.y + 20, { count: 2, speed: 60, up: -40, life: 0.3, size: 4, colors: ['#ff9f1c', '#ffd23f', '#ff6b35'], gravity: -200 });
      }
    }
    // Goal check: cargo wheel inside the flag zone on the far side.
    if (state.goal && state.launched && !state.complete) {
      const cargo = physics.bodies.find((b) => b.isCargo && !b.dead);
      if (cargo && cargo.x > state.goal.x0 && cargo.x < state.goal.x1 && cargo.y > FIELD.groundY - 120) {
        state.complete = true;
        state.completeText = `Bridge crossed in ${state.elapsed.toFixed(1)}s with ${state.planksUsed} planks!`;
        addScore(250, cargo.x, cargo.y - 50, '+250 GOAL!');
        particles.confetti(cargo.x, cargo.y - 40);
        if (winSound) winSound();
      }
    }
    if (state.score > state.best) state.best = state.score;
  }

  loadChallenge('free');

  return {
    state, physics, particles, random,
    loadChallenge, reset, clearField,
    spawnBall, spawnBox, spawnWheel, spawnBomb, spawnRocket, spawnPlank,
    launchCargo, showMessage, addScore, step,
    onSounds(hooks) {
      impactSound = hooks.impact ?? null;
      explodeSound = hooks.explode ?? null;
      starSound = hooks.star ?? null;
      winSound = hooks.win ?? null;
    },
  };
}
