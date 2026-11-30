// Crashyard's game state: score, challenge progress, spawning, and the rules
// that turn physics events into points. No drawing and no DOM in here —
// main.js wires this to the renderer and the toolbar.
import { CHALLENGES, FIELD, STEP } from './config.js';
import { createPhysics, makeCircle, makeRect, EVENT_EXPLODE, EVENT_FRACTURE } from './physics.js';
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
  let crackSound = null;

  // Undo history: snapshots of the world before each player edit (cap 30,
  // oldest dropped). A snapshot holds every body (static ones too — pegs
  // and stops are part of the scene), the constraints by body id, and the
  // score/progress state. Particles are visual only and are not snapshotted.
  const HISTORY_LIMIT = 30;
  const history = [];

  function snapshot() {
    history.push({
      bodies: JSON.parse(JSON.stringify(physics.bodies)),
      constraints: physics.constraints.map((c) => ({
        kind: c.kind, aId: c.a.id, bId: c.b.id,
        ax: c.ax, ay: c.ay, bx: c.bx, by: c.by, rest: c.rest, stiffness: c.stiffness,
      })),
      score: state.score,
      stars: state.stars,
      ballsUsed: state.ballsUsed,
      boxesUsed: state.boxesUsed,
      planksUsed: state.planksUsed,
      elapsed: state.elapsed,
      launched: state.launched,
      complete: state.complete,
      completeText: state.completeText,
      failed: state.failed,
      efficiencyAwarded: state.efficiencyAwarded,
    });
    if (history.length > HISTORY_LIMIT) history.shift();
  }

  function undo() {
    const snap = history.pop();
    if (!snap) { showMessage('Nothing to undo', 1.5); return false; }
    const bodies = snap.bodies.map((b) => ({ ...b }));
    physics.bodies.length = 0;
    for (const b of bodies) physics.bodies.push(b);
    physics.constraints.length = 0;
    for (const c of snap.constraints) {
      const a = bodies.find((b) => b.id === c.aId);
      const b = bodies.find((b) => b.id === c.bId);
      if (a && b) physics.addConstraint(c.kind, a, b, c.ax, c.ay, c.bx, c.by, c.rest, c.stiffness);
    }
    physics.releaseGrab();
    state.score = snap.score;
    state.stars = snap.stars;
    state.ballsUsed = snap.ballsUsed;
    state.boxesUsed = snap.boxesUsed;
    state.planksUsed = snap.planksUsed;
    state.elapsed = snap.elapsed;
    state.launched = snap.launched;
    state.complete = snap.complete;
    state.completeText = snap.completeText;
    state.failed = snap.failed;
    state.efficiencyAwarded = snap.efficiencyAwarded;
    showMessage('Undone', 1.2);
    return true;
  }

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
    boxesUsed: 0,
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
    winOnStars: false,
    par: null,
    failed: false,
    bombTimer: 0,
    efficiencyAwarded: false,
    starStart: null,
  };

  function showMessage(text, seconds = 3) {
    state.message = text;
    state.messageTimer = seconds;
  }

  function addScore(points, x, y, text) {
    state.score += points;
    if (x !== undefined) particles.popup(x, y, text ?? `+${points}`);
  }

  function starStr(n) { return '★'.repeat(n) + '☆'.repeat(3 - n); }

  /** Efficiency rating for the current challenge: 3 stars at par or better. */
  function efficiency() {
    if (!state.par) return { stars: 1, bonus: 50 };
    let usage;
    let par;
    if (state.par.planks !== undefined) { usage = state.planksUsed; par = state.par.planks; }
    else if (state.par.pieces !== undefined) {
      usage = state.ballsUsed + state.planksUsed + state.boxesUsed; par = state.par.pieces;
    } else if (state.par.balls !== undefined) { usage = state.ballsUsed; par = state.par.balls; }
    else return { stars: 1, bonus: 50 };
    const stars = usage <= par ? 3 : usage <= par + 2 ? 2 : 1;
    return { stars, bonus: stars === 3 ? 150 : stars === 2 ? 100 : 50 };
  }

  /** Award the one-time efficiency bonus at completion; returns the rating. */
  function awardEfficiency(x, y) {
    const e = efficiency();
    if (!state.efficiencyAwarded) {
      state.efficiencyAwarded = true;
      addScore(e.bonus, x, y, `+${e.bonus} EFFICIENCY`);
    }
    return e;
  }

  function loadChallenge(id) {
    state.challenge = id;
    history.length = 0; // New challenge, fresh undo stack.
    state.stars = 0;
    state.starsTotal = 0;
    state.ballsUsed = 0;
    state.boxesUsed = 0;
    state.planksUsed = 0;
    state.elapsed = 0;
    state.complete = false;
    state.completeText = '';
    state.launched = false;
    state.failed = false;
    state.bombTimer = 0;
    state.efficiencyAwarded = false;
    state.starStart = null;
    const info = buildChallenge(physics, id);
    state.starsTotal = info.targets;
    state.goal = info.goal;
    state.hint = info.hint;
    state.winOnStars = info.winOnStars ?? false;
    state.par = info.par ?? null;
    const starBody = physics.bodies.find((b) => b.isTarget);
    if (starBody) state.starStart = { x: starBody.x, y: starBody.y };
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
    state.boxesUsed += 1;
    return b;
  }

  function spawnWheel(x, y) {
    const b = makeCircle(x, y, 26, { material: 'wheel', color: '#5d7086', restitution: 0.2, friction: 0.9, density: 1.2 });
    b.label = 'wheel';
    physics.addBody(b);
    return b;
  }

  function spawnBomb(x, y, blastRadius = 180, blastPower = 620) {
    const b = makeCircle(x, y, 17, {
      material: 'bomb', color: '#2b2f36', restitution: 0.3, friction: 0.5, bomb: true, fuse: 1.5,
      blastRadius, blastPower,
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
    b.bornAt = physics.now();
    physics.addBody(b);
    state.planksUsed += 1;
    return b;
  }

  function launchCargo() {
    if (state.challenge !== 'bridge') return false;
    const cargo = physics.bodies.find((b) => b.isCargo && !b.dead);
    if (!cargo) return false;
    cargo.sleeping = false;
    cargo.sleepTimer = 0;
    cargo.vx = 320;
    cargo.vy = -60;
    cargo.angVel = 0;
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
      if (e.type === EVENT_FRACTURE) {
        particles.woodChips(e.x, e.y);
        if (crackSound) crackSound();
      }
    }
    particles.step(STEP);
    // Stars knocked to the ground count, once each.
    for (const b of physics.bodies) {
      if (b.isTarget && !b.targetCounted && b.y > FIELD.groundY - 44) {
        b.targetCounted = true;
        // In Protect the star falling means failure, not a point.
        if (state.challenge === 'protect') {
          state.failed = true;
          showMessage('The star fell! Press R to retry.', 4);
        } else {
          state.stars += 1;
          addScore(100, b.x, b.y - 30, '+100 STAR!');
          particles.starBurst(b.x, b.y);
          if (starSound) starSound();
          // Win-by-stars challenges (knockdown, tower, catapult) are won
          // when every star is down; the bridge is won at the flag, and
          // free play has no win state.
          if (state.stars >= state.starsTotal && !state.complete && state.winOnStars) {
            state.complete = true;
            const e = awardEfficiency(b.x, b.y - 70);
            const label = (CHALLENGES.find((c) => c.id === state.challenge) ?? {}).label ?? state.challenge;
            if (state.challenge === 'knockdown') {
              state.completeText = `All ${state.starsTotal} stars down! Tower demolished! ${starStr(e.stars)} +${e.bonus} efficiency`;
            } else {
              state.completeText = `${label} cleared in ${state.elapsed.toFixed(1)}s! ${starStr(e.stars)} +${e.bonus} efficiency`;
            }
            addScore(150, b.x, b.y - 70, '+150 BONUS');
            if (winSound) winSound();
          } else if (state.challenge === 'free' && state.stars >= state.starsTotal) {
            showMessage('All stars down! Build a tower and do it again!', 3);
          }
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
        const e = awardEfficiency(cargo.x, cargo.y - 50);
        state.completeText = `Bridge crossed in ${state.elapsed.toFixed(1)}s with ${state.planksUsed} planks (par ${state.par?.planks ?? '?'})! ${starStr(e.stars)} +${e.bonus} efficiency`;
        addScore(250, cargo.x, cargo.y - 50, '+250 GOAL!');
        particles.confetti(cargo.x, cargo.y - 40);
        if (winSound) winSound();
      }
    }
    // Protect: rain a gentler bomb near the star every 2s; survive 20s to win.
    // The gentler blast (radius 120, power 400) is the tuning that makes a
    // roof overhead enough: a full-strength bomb on the roof still shoves the
    // star sideways off its pedestal, a few px per hit, until it falls.
    if (state.challenge === 'protect' && !state.complete && !state.failed) {
      state.bombTimer += STEP;
      if (state.bombTimer >= 2.0) {
        state.bombTimer = 0;
        spawnBomb(560 + random() * 200, 120, 120, 400);
      }
      if (state.elapsed >= 20) {
        state.complete = true;
        const starBody = physics.bodies.find((b) => b.isTarget && !b.dead);
        const moved = starBody && state.starStart
          ? Math.hypot(starBody.x - state.starStart.x, starBody.y - state.starStart.y) : 99;
        const stars = moved < 6 ? 3 : 2;
        const bonus = stars === 3 ? 150 : 100;
        if (!state.efficiencyAwarded) {
          state.efficiencyAwarded = true;
          addScore(bonus, 660, 480, `+${bonus} EFFICIENCY`);
        }
        state.completeText = `Star protected for 20.0s! ${starStr(stars)} +${bonus} efficiency`;
        particles.confetti(660, 500);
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
    launchCargo, showMessage, addScore, step, snapshot, undo,
    historyLength() { return history.length; },
    onSounds(hooks) {
      impactSound = hooks.impact ?? null;
      explodeSound = hooks.explode ?? null;
      starSound = hooks.star ?? null;
      winSound = hooks.win ?? null;
      crackSound = hooks.crack ?? null;
    },
  };
}
