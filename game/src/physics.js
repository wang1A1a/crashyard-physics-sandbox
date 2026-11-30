// Crashyard's own small 2D rigid-body engine: circles and rectangles, gravity,
// impulse collisions with friction and restitution, springs and ropes, a mouse
// joint for grabbing and throwing, and explosions. No library, plain JS.
// Bodies are plain objects; the world keeps them in one array.

import { FIELD, GRAVITY, MAX_BODIES } from './config.js';

export const EVENT_IMPACT = 1;
export const EVENT_EXPLODE = 2;
export const EVENT_FRACTURE = 3;

/** Peak normal impulse a plank must take in one substep before it snaps.
 * Tuned by sweeping the threshold against the real scenarios (probe runs
 * 2026-11-30, seed 1): bridge cargo at 320px/s peaks below 30; a settling
 * knockdown tower peaks between 100 and 160; a bomb touching a plank peaks
 * above 275; a gentle bomb on a Protect roof still breaks roof planks but
 * the roof holds and the challenge completes at 250 (at 275 the star fell).
 * 250 sits in the middle of the safe window: ~1.6x above the worst
 * no-break peak, below every direct-bomb peak. */
let FRACTURE_THRESHOLD = 250;

let nextId = 1;

/** Make a circle body. `opts` may carry material, restitution, friction, density, label, etc. */
export function makeCircle(x, y, radius, opts = {}) {
  const density = opts.density ?? 1;
  const mass = Math.PI * radius * radius * density * 0.001;
  return {
    id: nextId++,
    kind: 'circle',
    x, y, vx: opts.vx ?? 0, vy: opts.vy ?? 0,
    angle: opts.angle ?? 0, angVel: opts.angVel ?? 0,
    r: radius, w: radius * 2, h: radius * 2,
    mass, invMass: mass > 0 ? 1 / mass : 0,
    inertia: 0.5 * mass * radius * radius,
    invInertia: 1 / (0.5 * mass * radius * radius),
    restitution: opts.restitution ?? 0.35,
    friction: opts.friction ?? 0.45,
    material: opts.material ?? 'rubber',
    color: opts.color ?? '#e5534b',
    label: opts.label ?? '',
    isStatic: false,
    isTarget: opts.isTarget ?? false,
    targetCounted: false,
    isCargo: opts.isCargo ?? false,
    bomb: opts.bomb ?? false,
    fuse: opts.fuse ?? 0,
    // Per-bomb blast tuning (protect mode uses gentler bombs so a roof
    // overhead is enough to keep the star safe). Defaults are the classic
    // bomb: radius 180, power 620.
    blastRadius: opts.blastRadius ?? 180,
    blastPower: opts.blastPower ?? 620,
    rocket: opts.rocket ?? false,
    burn: opts.burn ?? 0,
    thrust: 0,
    sleep: 0,
    sleeping: false,
    sleepTimer: 0,
    dead: false,
    // Stress tracking for wooden planks: peak records the largest normal
    // impulse this body took in the current substep; stress is peak scaled
    // by FRACTURE_THRESHOLD (0..1), recomputed every substep.
    peak: 0,
    stress: 0,
  };
}

/** Make a rectangle body. `opts` may carry material, restitution, friction, density, label. */
export function makeRect(x, y, width, height, opts = {}) {
  const density = opts.density ?? 1;
  const mass = width * height * density * 0.001;
  const body = {
    id: nextId++,
    kind: 'rect',
    x, y, vx: opts.vx ?? 0, vy: opts.vy ?? 0,
    angle: opts.angle ?? 0, angVel: opts.angVel ?? 0,
    w: width, h: height, r: 0,
    mass, invMass: mass > 0 ? 1 / mass : 0,
    inertia: (mass * (width * width + height * height)) / 12,
    invInertia: 0,
    restitution: opts.restitution ?? 0.08,
    friction: opts.friction ?? 0.65,
    material: opts.material ?? 'wood',
    color: opts.color ?? '#c98f4e',
    label: opts.label ?? '',
    isStatic: opts.isStatic ?? false,
    isTarget: false,
    targetCounted: false,
    isCargo: false,
    bomb: false,
    fuse: 0,
    rocket: false,
    burn: 0,
    thrust: 0,
    sleep: 0,
    sleeping: false,
    sleepTimer: 0,
    dead: false,
    // Stress tracking (see makeCircle). bornAt is the simulation clock when
    // this body was created; a fresh plank gets a 0.25s grace period before
    // it can fracture, so one hard hit cannot shred it in a chain.
    peak: 0,
    stress: 0,
    bornAt: 0,
  };
  if (body.isStatic) { body.invMass = 0; body.invInertia = 0; }
  else body.invInertia = 1 / body.inertia;
  if (body.kind === 'circle') body.invInertia = 1 / body.inertia;
  return body;
}

/** A static rectangle (platform, shelf, wall): infinite mass, never moves. */
export function makeStaticRect(x, y, width, height, opts = {}) {
  const body = makeRect(x, y, width, height, { ...opts, isStatic: true });
  body.material = opts.material ?? 'stone';
  return body;
}

export function bodyVertices(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return corners.map(([lx, ly]) => ({ x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c }));
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/** Create the physics world: bodies, constraints, particles hooks and step(). */
export function createPhysics(onImpact, onExplode) {
  const bodies = [];
  const constraints = []; // {a, b, ax, ay, bx, by, rest, kind:'spring'|'rope', stiffness}
  let mouseJoint = null; // {body, lx, ly, tx, ty}
  let gravityScale = 1;
  let shake = 0;
  let simTime = 0; // Simulation clock, in seconds; bornAt stamps read from it.
  let gap = null; // {x0, x1} or null: a hole in the floor (bridge challenge)
  // Dummy static body standing in for the floor in applyImpulse calls, so
  // ground contacts get real point impulses (and counter-torque) instead of
  // a plain vertical lift.
  const GROUND_BODY = { x: 0, y: 0, vx: 0, vy: 0, angVel: 0, invMass: 0, invInertia: 0, sleeping: false, sleepTimer: 0 };

  function setGap(g) { gap = g; }

  function inGap(x) { return gap !== null && x > gap.x0 && x < gap.x1; }

  function addBody(body) {
    if (bodies.length >= MAX_BODIES) return null;
    bodies.push(body);
    return body;
  }

  function removeBody(body) {
    const i = bodies.indexOf(body);
    if (i >= 0) bodies.splice(i, 1);
    if (mouseJoint && mouseJoint.body === body) mouseJoint = null;
    for (let i = constraints.length - 1; i >= 0; i -= 1) {
      if (constraints[i].a === body || constraints[i].b === body) constraints.splice(i, 1);
    }
  }

  function clearDynamic() {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      if (!bodies[i].isStatic) bodies.splice(i, 1);
    }
    constraints.length = 0;
    mouseJoint = null;
  }

  function clearAll() {
    bodies.length = 0;
    constraints.length = 0;
    mouseJoint = null;
  }

  function addConstraint(kind, a, b, ax, ay, bx, by, rest, stiffness = 0.5) {
    const c = { kind, a, b, ax, ay, bx, by, rest, stiffness };
    constraints.push(c);
    return c;
  }

  function bodyAt(x, y) {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i];
      if (b.isStatic) continue;
      if (b.kind === 'circle') {
        const dx = x - b.x;
        const dy = y - b.y;
        if (dx * dx + dy * dy <= b.r * b.r) return b;
      } else {
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        const dx = x - b.x;
        const dy = y - b.y;
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
      }
    }
    return null;
  }

  function grab(body, x, y) {
    if (!body || body.isStatic) return;
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    const dx = x - body.x;
    const dy = y - body.y;
    mouseJoint = { body, lx: dx * c - dy * s, ly: dx * s + dy * c, tx: x, ty: y };
    body.sleep = 0;
    body.sleeping = false;
    body.sleepTimer = 0;
  }

  function moveGrab(x, y) {
    if (mouseJoint) { mouseJoint.tx = x; mouseJoint.ty = y; }
  }

  function releaseGrab() { mouseJoint = null; }

  function explode(x, y, radius, power) {
    shake = Math.max(shake, 10);
    if (onExplode) onExplode(x, y, radius);
    for (const b of bodies) {
      if (b.isStatic || b.dead) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius + (b.kind === 'circle' ? b.r : b.w / 2)) continue;
      const fall = 1 - d / (radius + 80);
      const imp = power * fall;
      b.vx += (dx / d) * imp;
      b.vy += (dy / d) * imp - imp * 0.35;
      b.angVel += (dx > 0 ? 1 : -1) * imp * 0.004;
      b.sleep = 0;
      b.sleeping = false;
      b.sleepTimer = 0;
    }
  }

  // ---- collision helpers ----

  function applyImpulse(a, b, px, py, nx, ny, pen, restitution, friction, correct = true) {
    const raX = px - a.x;
    const raY = py - a.y;
    const rbX = px - b.x;
    const rbY = py - b.y;
    const invMass = a.invMass + b.invMass;
    if (invMass === 0) return 0;
    // Positional correction, split by inverse mass, with a little slop.
    // Only the first contact of a pair corrects: correcting per contact
    // point over-separates stacked boxes and pumps energy into the tower.
    if (correct) {
      const slop = 0.2;
      const corr = Math.max(pen - slop, 0) * 0.6 / invMass;
      a.x -= nx * corr * a.invMass;
      a.y -= ny * corr * a.invMass;
      b.x += nx * corr * b.invMass;
      b.y += ny * corr * b.invMass;
    }
    // Relative velocity at the contact point.
    const vaX = a.vx - a.angVel * raY;
    const vaY = a.vy + a.angVel * raX;
    const vbX = b.vx - b.angVel * rbY;
    const vbY = b.vy + b.angVel * rbX;
    const rvX = vbX - vaX;
    const rvY = vbY - vaY;
    const velN = rvX * nx + rvY * ny;
    if (velN > 0) return 0;
    const raCn = raX * ny - raY * nx;
    const rbCn = rbX * ny - rbY * nx;
    const denom = invMass + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    let j = -(1 + restitution) * velN / denom;
    const jx = j * nx;
    const jy = j * ny;
    // Peak impulse for stress/fracture: the largest single hit this body
    // took in the current substep. (The ground dummy gets a peak field too;
    // it is never rendered or fractured, so it is harmless.)
    if (j > 0) {
      a.peak = Math.max(a.peak ?? 0, j);
      b.peak = Math.max(b.peak ?? 0, j);
    }
    if (j > 40) { a.sleeping = false; a.sleepTimer = 0; b.sleeping = false; b.sleepTimer = 0; }
    a.vx -= jx * a.invMass;
    a.vy -= jy * a.invMass;
    a.angVel -= a.invInertia * (raX * jy - raY * jx);
    b.vx += jx * b.invMass;
    b.vy += jy * b.invMass;
    b.angVel += b.invInertia * (rbX * jy - rbY * jx);
    // Friction, clamped by the normal impulse. Recompute the relative
    // velocity after the normal impulse: using the pre-impulse velocity
    // here over-applies friction and injects energy.
    const va2X = a.vx - a.angVel * raY;
    const va2Y = a.vy + a.angVel * raX;
    const vb2X = b.vx - b.angVel * rbY;
    const vb2Y = b.vy + b.angVel * rbX;
    const rv2X = vb2X - va2X;
    const rv2Y = vb2Y - va2Y;
    const tx = -ny;
    const ty = nx;
    const velT = rv2X * tx + rv2Y * ty;
    const raCt = raX * ty - raY * tx;
    const rbCt = rbX * ty - rbY * tx;
    const denomT = invMass + raCt * raCt * a.invInertia + rbCt * rbCt * b.invInertia;
    let jt = -velT / denomT;
    const maxF = j * friction;
    jt = clamp(jt, -maxF, maxF);
    a.vx -= jt * tx * a.invMass;
    a.vy -= jt * ty * a.invMass;
    a.angVel -= a.invInertia * (raX * jt * ty - raY * jt * tx);
    b.vx += jt * tx * b.invMass;
    b.vy += jt * ty * b.invMass;
    b.angVel += b.invInertia * (rbX * jt * ty - rbY * jt * tx);
    return j;
  }

  function collideCircleCircle(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rr = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 === 0) return 0;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const px = a.x + nx * a.r;
    const py = a.y + ny * a.r;
    return applyImpulse(a, b, px, py, nx, ny, rr - d,
      Math.max(a.restitution, b.restitution), Math.min(a.friction, b.friction));
  }

  function collideCircleRect(circle, rect) {
    const c = Math.cos(-rect.angle);
    const s = Math.sin(-rect.angle);
    const dx = circle.x - rect.x;
    const dy = circle.y - rect.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const cx = clamp(lx, -rect.w / 2, rect.w / 2);
    const cy = clamp(ly, -rect.h / 2, rect.h / 2);
    let nx;
    let ny;
    let pen;
    let px;
    let py;
    if (cx === lx && cy === ly) {
      // Centre inside the rect: push out along the smallest exit.
      const ex = rect.w / 2 - Math.abs(lx);
      const ey = rect.h / 2 - Math.abs(ly);
      if (ex < ey) { nx = lx > 0 ? 1 : -1; ny = 0; pen = ex + circle.r; }
      else { nx = 0; ny = ly > 0 ? 1 : -1; pen = ey + circle.r; }
      const rc = Math.cos(rect.angle);
      const rs = Math.sin(rect.angle);
      const wx = nx * rc - ny * rs;
      const wy = nx * rs + ny * rc;
      nx = wx; ny = wy;
      px = circle.x; py = circle.y;
    } else {
      const ddx = lx - cx;
      const ddy = ly - cy;
      const d = Math.hypot(ddx, ddy);
      if (d >= circle.r) return 0;
      // Step-up assist: a circle rolling into a low, near-flat wooden step
      // (a plank lying on the ground) climbs it instead of bouncing back
      // off the corner. Only when the contact is on the top edge from the
      // side, the step is at most 10px, and the circle is moving mostly
      // horizontally toward the plank. The lift is positional; the 0.85
      // slowdown applies only on a hard first engagement (step > 4px), so
      // the wheel does not stall while it rolls up over several frames.
      if (rect.material === 'wood' && Math.abs(rect.angle) < 0.1
        && cy === -rect.h / 2 && Math.abs(lx) > rect.w / 2) {
        const stepH = ly + circle.r + rect.h / 2;
        const vx = circle.vx;
        if (stepH > 0 && stepH <= 10 && Math.abs(vx) > 60
          && Math.abs(vx) > Math.abs(circle.vy) * 1.5
          && Math.sign(vx) === Math.sign(rect.x - circle.x)
          && ly < -rect.h / 2 - circle.r * 0.2) {
          const topY = rect.y - rect.h / 2;
          circle.y = topY - circle.r;
          if (stepH > 4 && Math.abs(vx) <= 300) circle.vx *= 0.85;
          if (circle.vy > 0) circle.vy = 0;
          circle.sleeping = false; circle.sleepTimer = 0;
          return 0;
        }
      }
      const rc = Math.cos(rect.angle);
      const rs = Math.sin(rect.angle);
      nx = (ddx / d) * rc - (ddy / d) * rs;
      ny = (ddx / d) * rs + (ddy / d) * rc;
      pen = circle.r - d;
      px = rect.x + cx * rc - cy * rs;
      py = rect.y + cx * rs + cy * rc;
    }
    // Normal must point from rect to circle.
    return applyImpulse(rect, circle, px, py, nx, ny, pen,
      Math.max(rect.restitution, circle.restitution), Math.min(rect.friction, circle.friction));
  }

  function project(vertices, ax, ay) {
    let min = Infinity;
    let max = -Infinity;
    for (const v of vertices) {
      const p = v.x * ax + v.y * ay;
      if (p < min) min = p;
      if (p > max) max = p;
    }
    return { min, max };
  }

  function collideRectRect(a, b) {
    const va = bodyVertices(a);
    const vb = bodyVertices(b);
    const axes = [];
    for (const [vs, from] of [[va, 'a'], [vb, 'b']]) {
      for (let i = 0; i < 2; i += 1) {
        const p = vs[i];
        const q = vs[(i + 1) % 4];
        const ex = q.x - p.x;
        const ey = q.y - p.y;
        const len = Math.hypot(ex, ey) || 1;
        axes.push({ x: -ey / len, y: ex / len, from });
      }
    }
    let bestPen = Infinity;
    let bestAxis = null;
    for (const ax of axes) {
      const pa = project(va, ax.x, ax.y);
      const pb = project(vb, ax.x, ax.y);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return 0;
      if (overlap < bestPen) { bestPen = overlap; bestAxis = ax; }
    }
    // Normal from a to b.
    let nx = bestAxis.x;
    let ny = bestAxis.y;
    if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }

    // Contact manifold by face clipping (Box2D-lite style): the reference
    // face is the face of the rect the separating axis came from, the
    // incident face is the opposite face of the other rect, clipped to the
    // reference face's span. Two contacts at the ends of the shared face
    // cancel each other's torque, so a box on two boxes below stays level
    // — a single centroid contact, or a single corner that registers first,
    // tips the stack over a step at a time.
    function faceEndpoints(body, normal) {
      const vs = bodyVertices(body);
      let best = null;
      let bestDot = -Infinity;
      for (let i = 0; i < 4; i += 1) {
        const p = vs[i];
        const q = vs[(i + 1) % 4];
        const ex = q.x - p.x;
        const ey = q.y - p.y;
        const len = Math.hypot(ex, ey) || 1;
        const fnx = ey / len;
        const fny = -ex / len;
        const d = fnx * normal.x + fny * normal.y;
        if (d > bestDot) { bestDot = d; best = { p, q, nx: fnx, ny: fny }; }
      }
      return best;
    }
    const ref = bestAxis.from === 'a' ? a : b;
    const inc = bestAxis.from === 'a' ? b : a;
    const nRef = bestAxis.from === 'a' ? { x: nx, y: ny } : { x: -nx, y: -ny };
    const refFace = faceEndpoints(ref, nRef);
    const incFace = faceEndpoints(inc, { x: -nRef.x, y: -nRef.y });
    const t = { x: -nRef.y, y: nRef.x };
    const refCenter = { x: (refFace.p.x + refFace.q.x) / 2, y: (refFace.p.y + refFace.q.y) / 2 };
    const tMin = Math.min(refFace.p.x * t.x + refFace.p.y * t.y, refFace.q.x * t.x + refFace.q.y * t.y);
    const tMax = Math.max(refFace.p.x * t.x + refFace.p.y * t.y, refFace.q.x * t.x + refFace.q.y * t.y);
    // Clip the incident segment against the reference face's side planes.
    function clipSegment(p1, p2, keep, bound) {
      const v1 = p1.x * t.x + p1.y * t.y;
      const v2 = p2.x * t.x + p2.y * t.y;
      const k1 = keep(v1);
      const k2 = keep(v2);
      if (k1 && k2) return [p1, p2];
      if (!k1 && !k2) return [];
      const f = (bound - v1) / (v2 - v1 || 0.0001);
      const cross = { x: p1.x + (p2.x - p1.x) * f, y: p1.y + (p2.y - p1.y) * f };
      return k1 ? [p1, cross] : [cross, p2];
    }
    let seg = [incFace.p, incFace.q];
    seg = clipSegment(seg[0], seg[1], (v) => v >= tMin, tMin);
    if (seg.length === 2) seg = clipSegment(seg[0], seg[1], (v) => v <= tMax, tMax);
    const contacts = [];
    for (const p of seg) {
      const pen = -(p.x - refCenter.x) * nRef.x - (p.y - refCenter.y) * nRef.y;
      if (pen >= -0.5) contacts.push({ p, pen: Math.max(0, pen) });
    }
    if (contacts.length === 0) {
      contacts.push({ p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pen: bestPen });
    }
    const rest = Math.min(a.restitution, b.restitution);
    const fric = Math.min(a.friction, b.friction);
    let total = 0;
    contacts.forEach(({ p, pen }, i) => {
      total += applyImpulse(a, b, p.x, p.y, nx, ny, pen, rest, fric, i === 0);
    });
    return total;
  }

  function collideWithBounds(b, dt) {
    const ground = FIELD.groundY;
    if (b.kind === 'circle') {
      if (!inGap(b.x) && b.y + b.r > ground) {
        const impact = b.vy;
        b.y = ground - b.r;
        if (b.vy > 0) b.vy = -b.vy * b.restitution;
        b.vx *= 0.995;
        b.angVel += b.vx * 0.002;
        if (impact > 260 && onImpact) onImpact(b, impact, b.x, ground);
      }
      if (b.x - b.r < 0) { b.x = b.r; if (b.vx < 0) b.vx = -b.vx * b.restitution; }
      if (b.x + b.r > FIELD.width) { b.x = FIELD.width - b.r; if (b.vx > 0) b.vx = -b.vx * b.restitution; }
      if (b.y - b.r < 0) { b.y = b.r; if (b.vy < 0) b.vy = -b.vy * b.restitution; }
    } else {
      const vs = bodyVertices(b);
      // Ground contact is per-vertex, not per-centre: a plank spanning the
      // bridge gap rests on the lips at its corners even though its centre
      // hangs over the hole. Each vertex over solid ground that sinks below
      // the ground line gets a real impulse at that vertex, so the ground
      // pushes the corner back up instead of the plank tipping over it.
      let lowest = -Infinity;
      for (const v of vs) if (v.y > lowest) lowest = v.y;
      // Ground friction: a box resting on the floor should stop sliding.
      if (lowest > ground - 2 && Math.abs(b.vy) < 60) {
        b.vx *= 0.9;
        b.angVel *= 0.9;
      }
      const impact = b.vy;
      for (const v of vs) {
        if (!inGap(v.x) && v.y > ground) {
          applyImpulse(GROUND_BODY, b, v.x, ground, 0, -1, v.y - ground, 0, 0.6, true);
        }
      }
      if (impact > 260 && onImpact) onImpact(b, impact, b.x, ground);
    }
      if (b.x < 20) { b.x = 20; if (b.vx < 0) b.vx = -b.vx * 0.3; }
      if (b.x > FIELD.width - 20) { b.x = FIELD.width - 20; if (b.vx > 0) b.vx = -b.vx * 0.3; }
    void dt;
  }

  function solveConstraints() {
    for (const c of constraints) {
      const a = c.a;
      const b = c.b;
      if (a.dead || b.dead) continue;
      const ca = Math.cos(a.angle);
      const sa = Math.sin(a.angle);
      const ax = a.x + c.ax * ca - c.ay * sa;
      const ay = a.y + c.ax * sa + c.ay * ca;
      const cb = Math.cos(b.angle);
      const sb = Math.sin(b.angle);
      const bx = b.x + c.bx * cb - c.by * sb;
      const by = b.y + c.bx * sb + c.by * cb;
      let dx = bx - ax;
      let dy = by - ay;
      const d = Math.hypot(dx, dy) || 0.0001;
      dx /= d; dy /= d;
      const err = d - c.rest;
      if (c.kind === 'rope' && err <= 0) continue;
      const k = c.kind === 'spring' ? c.stiffness * 0.35 : 0.8;
      const inv = a.invMass + b.invMass;
      if (inv === 0) continue;
      const corr = err * k / inv;
      a.x += dx * corr * a.invMass;
      a.y += dy * corr * a.invMass;
      b.x -= dx * corr * b.invMass;
      b.y -= dy * corr * b.invMass;
    }
    if (mouseJoint) {
      const j = mouseJoint;
      const b = j.body;
      if (b.dead) { mouseJoint = null; return; }
      const ca = Math.cos(b.angle);
      const sa = Math.sin(b.angle);
      const ax = b.x + j.lx * ca - j.ly * sa;
      const ay = b.y + j.lx * sa + j.ly * ca;
      const dx = j.tx - ax;
      const dy = j.ty - ay;
      b.vx += dx * 14 * (1 / 60);
      b.vy += dy * 14 * (1 / 60);
      b.vx *= 0.92;
      b.vy *= 0.92;
      b.angVel *= 0.94;
    }
  }

  /** Snap an over-stressed wooden plank into two halves along its long
   * axis. The halves inherit angle, velocity and spin, drift apart at
   * ±30px/s, and start with zero stress and a fresh bornAt so the same hit
   * cannot shred them again. The original is marked dead; the step loop's
   * cleanup removes it (and leaves any rope/spring on it inert, the same
   * way a detonated bomb's constraints are left). At most two pieces are
   * ever produced, so body count cannot explode. */
  function tryFracture(b, events) {
    if (b.kind !== 'rect' || b.material !== 'wood' || b.isStatic || b.dead) return;
    if (b.w < 60 || (b.stress ?? 0) < 1) return;
    if (simTime - (b.bornAt ?? 0) < 0.25) return;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const halfLen = b.w / 2;
    const off = b.w / 4;
    let made = 0;
    for (const sign of [-1, 1]) {
      const half = makeRect(b.x + c * off * sign, b.y + s * off * sign, halfLen, b.h, {
        material: 'wood', color: b.color, density: 0.7, angle: b.angle,
        vx: b.vx, vy: b.vy, angVel: b.angVel,
        restitution: b.restitution, friction: b.friction,
      });
      half.vx += c * 30 * sign;
      half.vy += s * 30 * sign;
      half.stress = 0;
      half.peak = 0;
      half.bornAt = simTime;
      if (addBody(half)) made += 1;
    }
    if (made > 0) {
      b.dead = true;
      if (events) events.push({ type: EVENT_FRACTURE, x: b.x, y: b.y });
    }
  }

  /** Advance the simulation by dt seconds (fixed step from the caller). */
  function step(dt, events) {
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s += 1) {
      simTime += h;
      for (const b of bodies) {
        if (b.isStatic || b.dead) continue;
        // A bomb's fuse and a rocket's burn run even while the body sleeps.
        if (b.bomb && b.fuse > 0) {
          b.fuse -= h;
          if (b.fuse <= 0) {
            b.dead = true;
            explode(b.x, b.y, b.blastRadius ?? 180, b.blastPower ?? 620);
            if (events) events.push({ type: EVENT_EXPLODE, x: b.x, y: b.y });
          }
        }
        if (b.sleeping) continue;
        b.vy += GRAVITY * gravityScale * h;
        if (b.rocket && b.burn > 0) {
          b.burn -= h;
          b.vy -= 1500 * h;
          b.vx *= 0.995;
          b.angVel *= 0.9;
          b.thrust = 1;
        } else b.thrust = 0;
        // Gentle damping so towers settle instead of jittering forever.
        b.vx *= (1 - 0.02 * h * 60 * 0.016);
        b.vy *= (1 - 0.005 * h * 60 * 0.016);
        b.angVel *= (1 - 0.12 * h * 60 * 0.016);
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 1400) { b.vx *= 1400 / speed; b.vy *= 1400 / speed; }
        if (Math.abs(b.angVel) > 14) b.angVel = Math.sign(b.angVel) * 14;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.angle += b.angVel * h;
      }
      for (let it = 0; it < 5; it += 1) {
        solveConstraints();
        for (let i = 0; i < bodies.length; i += 1) {
          const a = bodies[i];
          if (a.dead) continue;
          for (let j = i + 1; j < bodies.length; j += 1) {
            const b = bodies[j];
            if (b.dead) continue;
            if (a.isStatic && b.isStatic) continue;
            // Cheap broad-phase: skip pairs far apart.
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const reach = (a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2)
              + (b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2);
            if (dx * dx + dy * dy > reach * reach) continue;
            let imp = 0;
            if (a.kind === 'circle' && b.kind === 'circle') imp = collideCircleCircle(a, b);
            else if (a.kind === 'circle') imp = collideCircleRect(a, b);
            else if (b.kind === 'circle') imp = collideCircleRect(b, a);
            else imp = collideRectRect(a, b);
            if (imp > 90 && onImpact) {
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              onImpact(imp > 400 ? b : a, imp, mx, my);
            }
          }
        }
        for (const b of bodies) if (!b.dead) collideWithBounds(b, h);
      }
      // Stress: each wooden plank's peak impulse this substep, scaled by
      // the fracture threshold, then the peak resets for the next substep.
      // The displayed stress lingers briefly (0.95 decay per substep, so a
      // hard hit keeps the plank flushed red for a fraction of a second
      // instead of a single substep — otherwise the tint would be
      // invisible to the eye). Decay can only lower stress after the hit,
      // so it can never cause a stale fracture: after the 0.25s newborn
      // grace (30 substeps) a stress of 1 has decayed to 0.21.
      // Over-stressed planks snap in two (at most two pieces each).
      for (const b of bodies) {
        if (b.dead) continue;
        if (b.kind === 'rect' && b.material === 'wood' && !b.isStatic) {
          const fresh = clamp((b.peak ?? 0) / FRACTURE_THRESHOLD, 0, 1);
          b.stress = Math.max(fresh, (b.stress ?? 0) * 0.95);
          b.peak = 0;
          tryFracture(b, events);
        }
      }
      for (let i = bodies.length - 1; i >= 0; i -= 1) {
        if (bodies[i].dead) bodies.splice(i, 1);
      }
      // Sleep: a body that has barely moved for half a second stops being
      // integrated, so a settled tower stays built instead of jittering.
      for (const b of bodies) {
        if (b.isStatic || b.dead || b.sleeping) continue;
        if (b.bomb || (b.rocket && b.burn > 0)) { b.sleepTimer = 0; continue; }
        if (Math.hypot(b.vx, b.vy) < 10 && Math.abs(b.angVel) < 0.1) {
          b.sleepTimer += h;
          if (b.sleepTimer > 0.5) {
            b.sleeping = true;
            b.vx = 0; b.vy = 0; b.angVel = 0;
          }
        } else b.sleepTimer = 0;
      }
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 26);
  }

  return {
    bodies, constraints,
    addBody, removeBody, clearDynamic, clearAll, addConstraint,
    bodyAt, grab, moveGrab, releaseGrab, explode,
    now() { return simTime; },
    getFractureThreshold() { return FRACTURE_THRESHOLD; },
    setFractureThreshold(v) { FRACTURE_THRESHOLD = v; },
    get mouseJoint() { return mouseJoint; },
    get shake() { return shake; },
    getGap() { return gap; },
    setGap,
    setGravityScale(v) { gravityScale = v; },
    getGravityScale() { return gravityScale; },
    step,
  };
}
