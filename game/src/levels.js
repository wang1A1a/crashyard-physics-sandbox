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
  return { targets: 3, goal: null, hint: 'Drag the blue ball, knock the stars off the shelf!' };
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
  return { targets: 5, goal: null, hint: 'Throw balls or plant bombs — knock all 5 stars to the ground!' };
}

/** Bridge: a gap in the ground, a golden cargo wheel, and a flag on the far side. */
function buildBridge(physics) {
  physics.setGap({ x0: 700, x1: 900 });
  // Starter planks leaning on the left edge, ready to use (clear of the cargo).
  plank(physics, 540, FIELD.groundY - 40, 130, 0.5);
  plank(physics, 560, FIELD.groundY - 90, 130, -0.4);
  plank(physics, 500, FIELD.groundY - 140, 110, 0.9);
  // The golden cargo wheel waits on the left ledge.
  const cargo = makeCircle(620, FIELD.groundY - 30, 26, {
    material: 'wheel', color: '#f2c94c', restitution: 0.15, friction: 0.9, density: 1.4, isCargo: true,
  });
  cargo.label = 'cargo';
  physics.addBody(cargo);
  // A bonus star perched on a high shelf over the far side: it only counts
  // if the player knocks it down, never by sitting on the ground.
  physics.addBody(makeStaticRect(1030, 470, 130, 14, { material: 'wood', color: '#a06a2e' }));
  star(physics, 1030, 442);
  return {
    targets: 1,
    goal: { x0: 1000, x1: 1160, y: FIELD.groundY, label: 'FLAG' },
    hint: 'Lay planks across the gap, then press LAUNCH to roll the golden wheel to the flag!',
  };
}

export const BUILDERS = { free: buildFree, knockdown: buildKnockdown, bridge: buildBridge };

/** Build a challenge scene into the physics world and describe it. */
export function buildChallenge(physics, challengeId) {
  physics.clearAll();
  const build = BUILDERS[challengeId] ?? BUILDERS.free;
  return build(physics);
}
