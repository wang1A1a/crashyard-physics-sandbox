// Challenge scenes: what each mode builds on the field before the player
// touches anything. Every scene is made of the same bodies the player can
// spawn, so everything in it can be knocked, stacked or rebuilt.
import { FIELD } from './config.js';
import { makeCircle, makeRect, makeStaticRect } from './physics.js';

export const STAR_R = 14;

function star(physics, x, y) {
  const s = makeCircle(x, y, STAR_R, {
    material: 'gold', color: '#f2c94c', restitution: 0.25, friction: 0.4, density: 0.6, isTarget: true,
  });
  s.label = 'star';
  return physics.addBody(s);
}

function crate(physics, x, y, size = 52) {
  return physics.addBody(makeRect(x, y, size, size, { material: 'crate', color: '#d9a05b', density: 0.9 }));
}

function plank(physics, x, y, len, angle = 0) {
  return physics.addBody(makeRect(x, y, len, 14, { material: 'wood', color: '#c98f4e', density: 0.7, angle }));
}

function ball(physics, x, y, r = 22, color = '#e5534b') {
  return physics.addBody(makeCircle(x, y, r, { material: 'rubber', color, restitution: 0.62, friction: 0.4 }));
}

/** Free play: a small tower, a ramp, a shelf of stars and a few loose balls. */
function buildFree(physics) {
  physics.setGap(null);
  // A shelf with three gold stars, high on the right.
  physics.addBody(makeStaticRect(980, 400, 220, 16, { material: 'wood', color: '#a06a2e' }));
  star(physics, 920, 372);
  star(physics, 980, 372);
  star(physics, 1040, 372);
  // A crate tower on the left.
  crate(physics, 300, FIELD.groundY - 26);
  crate(physics, 360, FIELD.groundY - 26);
  crate(physics, 330, FIELD.groundY - 78);
  plank(physics, 330, FIELD.groundY - 112, 150, 0);
  crate(physics, 330, FIELD.groundY - 146);
  // A ramp the player can roll balls down.
  physics.addBody(makeStaticRect(620, 540, 220, 16, { material: 'wood', color: '#a06a2e', angle: -0.38 }));
  ball(physics, 560, 470, 22, '#4fc3f7');
  ball(physics, 700, 560, 18, '#7ee081');
  physics.addBody(makeCircle(760, 560, 26, { material: 'wheel', color: '#5d7086', restitution: 0.2, friction: 0.9, density: 1.2, label: 'wheel' }));
  // A living machine for the title screen: a pendulum that keeps swinging
  // while the title panel is up (the title screen keeps stepping the world).
  const peg = physics.addBody(makeStaticRect(1080, 150, 14, 14, { material: 'stone', color: '#5d7086' }));
  peg.label = 'peg';
  const bob = makeCircle(1080, 280, 20, { material: 'rubber', color: '#ff8fd1', restitution: 0.62, friction: 0.4 });
  bob.label = 'pendulum';
  bob.vx = 120;
  physics.addBody(bob);
  physics.addConstraint('rope', peg, bob, 0, 0, 0, 0, 130, 0.6);
  return { targets: 3, goal: null, winOnStars: false, par: null, hint: 'Drag the blue ball, knock the stars off the shelf!' };
}

/** Knockdown: a pyramid tower with five stars balanced on and around it. */
function buildKnockdown(physics) {
  physics.setGap(null);
  // The tower: three crates, two crates, one crate, plank caps.
  crate(physics, 600, FIELD.groundY - 26);
  crate(physics, 660, FIELD.groundY - 26);
  crate(physics, 720, FIELD.groundY - 26);
  crate(physics, 630, FIELD.groundY - 78);
  crate(physics, 690, FIELD.groundY - 78);
  plank(physics, 660, FIELD.groundY - 112, 190, 0);
  crate(physics, 660, FIELD.groundY - 146);
  plank(physics, 660, FIELD.groundY - 180, 120, 0);
  // Stars: on top, on the plank ends, and on two side shelves.
  star(physics, 660, FIELD.groundY - 208);
  star(physics, 585, FIELD.groundY - 126);
  star(physics, 735, FIELD.groundY - 126);
  physics.addBody(makeStaticRect(430, 470, 130, 14, { material: 'wood', color: '#a06a2e' }));
  star(physics, 430, 442);
  physics.addBody(makeStaticRect(890, 470, 130, 14, { material: 'wood', color: '#a06a2e' }));
  star(physics, 890, 442);
  // A couple of starter balls on the left, ready to throw.
  ball(physics, 240, 560, 24, '#e5534b');
  ball(physics, 300, 560, 20, '#4fc3f7');
  return { targets: 5, goal: null, winOnStars: true, par: { balls: 2 }, hint: 'Throw balls or plant bombs — knock all 5 stars to the ground!' };
}

/** Bridge: a gap in the ground, a golden cargo wheel, and a flag on the far side. */
function buildBridge(physics) {
  physics.setGap({ x0: 700, x1: 900 });
  // Starter planks lying flat on the ground, ready to grab (clear of the
  // cargo's path, two on the floor and one stacked across the seam).
  plank(physics, 420, FIELD.groundY - 7, 120, 0);
  plank(physics, 540, FIELD.groundY - 7, 100, 0);
  plank(physics, 480, FIELD.groundY - 21, 120, 0);
  // The golden cargo wheel waits on the left ledge, frozen until launch so
  // it cannot creep before the player is ready.
  const cargo = makeCircle(620, FIELD.groundY - 30, 26, {
    material: 'wheel', color: '#f2c94c', restitution: 0.15, friction: 0.9, density: 1.4, isCargo: true,
  });
  cargo.label = 'cargo';
  cargo.vx = 0; cargo.vy = 0; cargo.angVel = 0;
  cargo.sleeping = true; cargo.sleepTimer = 0;
  physics.addBody(cargo);
  // A bonus star perched on a high shelf over the far side: it only counts
  // if the player knocks it down, never by sitting on the ground.
  physics.addBody(makeStaticRect(1030, 470, 130, 14, { material: 'wood', color: '#a06a2e' }));
  star(physics, 1030, 442);
  return {
    targets: 1,
    goal: { x0: 1000, x1: 1160, y: FIELD.groundY, label: 'FLAG' },
    winOnStars: false,
    par: { planks: 3 },
    hint: 'Lay planks across the gap, then press LAUNCH to roll the golden wheel to the flag!',
  };
}

/** Tower: a high star on a wooden scaffold — stack your way up to it. */
function buildTower(physics) {
  physics.setGap(null);
  // A high scaffold with one star on top.
  physics.addBody(makeStaticRect(660, 300, 140, 14, { material: 'wood', color: '#a06a2e' }));
  star(physics, 660, 272);
  // Starter material on the left, out of the way.
  crate(physics, 300, FIELD.groundY - 26);
  crate(physics, 360, FIELD.groundY - 26);
  crate(physics, 420, FIELD.groundY - 26);
  crate(physics, 330, FIELD.groundY - 78);
  plank(physics, 300, FIELD.groundY - 112, 150, 0);
  plank(physics, 420, FIELD.groundY - 112, 150, 0);
  return {
    targets: 1, goal: null, winOnStars: true, par: { pieces: 8 },
    hint: 'Stack crates and planks to reach the high star!',
  };
}

/** Catapult: a steep ramp launch. A red ball waits at the top of a ramp,
 * held by a static stop block; grab it and throw it down the ramp (or drop
 * a crate on it) and it launches off the ramp's end and smashes the tower.
 * (A seesaw version was tried first: the engine's rope constraints only
 * translate bodies, they cannot hold a plank level, so the ramp — driven by
 * plain gravity — is the reliable design. A wedge crate was tried next, but
 * it creeps down the slope under the solver; a rope to an anchor crate was
 * tried after that, but the rope drags the crate along the ground. Only a
 * static stop block holds the ball perfectly still.) */
function buildCatapult(physics) {
  physics.setGap(null);
  // Steep static ramp, high on the right, low on the left.
  physics.addBody(makeStaticRect(950, 410, 300, 16, { material: 'wood', color: '#a06a2e', angle: -0.30 }));
  // The red ball waits near the top of the ramp, held by a static stop block
  // (a notch on the ramp). Static geometry is the only hold that never
  // creeps: a wedge crate slides down the slope under the solver, and a rope
  // to a crate drags the crate along the ground. Grab the ball and throw it
  // down the ramp — or drop a crate on it to knock it over the stop.
  const b = ball(physics, 1080, 340, 22, '#e5534b');
  const stop = physics.addBody(makeStaticRect(1040, 355, 20, 40, { material: 'stone', color: '#5d7086' }));
  stop.label = 'stop';
  // A small tower on the left, where the ball lands after the launch.
  crate(physics, 570, FIELD.groundY - 26);
  crate(physics, 630, FIELD.groundY - 26);
  crate(physics, 600, FIELD.groundY - 78);
  plank(physics, 600, FIELD.groundY - 112, 130, 0);
  star(physics, 560, FIELD.groundY - 140);
  star(physics, 600, FIELD.groundY - 140);
  star(physics, 640, FIELD.groundY - 140);
  // A starter crate on the left for the player to drop on the ball.
  crate(physics, 400, FIELD.groundY - 26);
  return {
    targets: 3, goal: null, winOnStars: true, par: { balls: 1 },
    hint: 'Grab the red ball and throw it down the ramp — or drop a crate on it to knock it over the stop!',
  };
}

/** Protect: bombs rain down — keep the gold star on its pedestal for 20s. */
function buildProtect(physics) {
  physics.setGap(null);
  // A stone pedestal with one gold star on top. Two small lips on the
  // pedestal ends keep the star from sliding off on a glancing blast: a roof
  // overhead still matters (a direct hit launches it clean over a lip), but
  // the star no longer walks off the edge a few px per bomb.
  physics.addBody(makeStaticRect(660, 560, 120, 16, { material: 'stone', color: '#5d7086' }));
  physics.addBody(makeStaticRect(606, 548, 12, 8, { material: 'stone', color: '#5d7086' }));
  physics.addBody(makeStaticRect(714, 548, 12, 8, { material: 'stone', color: '#5d7086' }));
  star(physics, 660, 532);
  // Building material on both sides.
  plank(physics, 420, FIELD.groundY - 7, 130, 0);
  plank(physics, 900, FIELD.groundY - 7, 130, 0);
  plank(physics, 480, FIELD.groundY - 21, 120, 0);
  crate(physics, 330, FIELD.groundY - 26);
  crate(physics, 990, FIELD.groundY - 26);
  return {
    targets: 1, goal: null, winOnStars: false, par: { damage: 0 },
    hint: 'Shield the star! Bombs fall every 2s — survive 20s!',
  };
}

export const BUILDERS = {
  free: buildFree, knockdown: buildKnockdown, bridge: buildBridge,
  tower: buildTower, catapult: buildCatapult, protect: buildProtect,
};

/** Build a challenge scene into the physics world and describe it. */
export function buildChallenge(physics, challengeId) {
  physics.clearAll();
  const build = BUILDERS[challengeId] ?? BUILDERS.free;
  return build(physics);
}
