// CRASHYARD v1.2 acceptance tests (A stage + B stage: undo, slow-mo,
// plank stress fracture). Usage: node tools/test-yard.mjs
// Drives the real game in headless Chrome through the window.__game hook:
// loads challenges, places pieces, steps the fixed 1/60s simulation
// directly (plus the live rAF loop), and asserts outcomes. Exits non-zero
// if any check fails.
import { launchChrome, newPage, sleep, waitForDebugger } from './cdp.mjs';

const GAME = 'file:///home/hatch/workspace/makefun/physics-sandbox/entry/game/index.html';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const chrome = launchChrome(9335, '/tmp/chrome-crashyard-test');
let exitCode = 0;
try {
  await waitForDebugger(9335);
  const cdp = await newPage(9335);
  await cdp.setViewport(1280, 720);
  const errors = [];
  cdp.onEvent((method, params) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails?.exception?.description || 'exception');
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  });
  await cdp.navigate(GAME);
  await sleep(1200);
  check('game boots, __game hook present', (await cdp.eval('!!window.__game')) === true);

  // Step the fixed simulation N times synchronously (deterministic).
  const step = (n) => cdp.eval(`(() => { for (let i = 0; i < ${n}; i++) __game.step(); return __game.state.elapsed; })()`);

  // 1. Bridge cargo frozen before launch: <1px of drift in 5s of game time.
  let r = await cdp.eval(`(() => {
    __game.loadChallenge('bridge');
    const c = __game.physics.bodies.find((b) => b.isCargo);
    return { x: c.x, y: c.y, sleeping: c.sleeping };
  })()`);
  await step(300);
  let r2 = await cdp.eval(`(() => {
    const c = __game.physics.bodies.find((b) => b.isCargo);
    return { x: c.x, y: c.y };
  })()`);
  const drift = Math.hypot(r2.x - r.x, r2.y - r.y);
  check('bridge cargo frozen before launch', drift < 1 && r.sleeping === true, `drift ${drift.toFixed(2)}px, sleeping=${r.sleeping}`);

  // 2. Slow wheel (200px/s) rolls over a flat 10px plank step (clean field).
  r = await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    __game.spawnPlank(500, 617, 700, 617);
    const w = __game.spawnWheel(400, 590);
    w.vx = 200; w.vy = 0; w.sleeping = false; w.sleepTimer = 0;
    return { id: w.id, x: w.x };
  })()`);
  await step(150);
  r2 = await cdp.eval(`(() => {
    const w = __game.physics.bodies.find((b) => b.id === ${r.id});
    return { x: w ? w.x : -1, y: w ? w.y : -1 };
  })()`);
  check('slow wheel crosses 10px plank step', r2.x > 700, `wheel x=${r2.x.toFixed(0)} (start ${r.x})`);

  // 3. Bridge full flow: 1 plank across, launch, cargo reaches the flag, 3 stars.
  r = await cdp.eval(`(() => {
    __game.loadChallenge('bridge');
    __game.spawnPlank(660, 617, 940, 617);
    __game.launchCargo();
    return { planks: __game.state.planksUsed };
  })()`);
  await step(300);
  r2 = await cdp.eval(`(() => ({ complete: __game.state.complete, text: __game.state.completeText, score: __game.state.score }))()`);
  check('bridge crossed with 1 plank', r2.complete === true, r2.text || 'not complete');
  check('bridge 1 plank earns 3 stars', r2.text.includes('★★★'), r2.text);

  // 4. Knockdown: bomb + balls knock stars down.
  await cdp.eval(`(() => {
    __game.loadChallenge('knockdown');
    __game.spawnBomb(660, 520);
    const b1 = __game.spawnBall(300, 420); b1.vx = 560; b1.vy = -120;
    const b2 = __game.spawnBall(220, 380); b2.vx = 480; b2.vy = -60;
  })()`);
  await step(300);
  r = await cdp.eval(`(() => ({ stars: __game.state.stars, total: __game.state.starsTotal, complete: __game.state.complete, text: __game.state.completeText }))()`);
  check('knockdown stars fall after bomb+balls', r.stars >= 3, `stars ${r.stars}/${r.total}, complete=${r.complete}`);

  // 5. Tower opens cleanly, star count matches HUD, win branch works.
  r = await cdp.eval(`(() => {
    __game.loadChallenge('tower');
    return { challenge: __game.state.challenge, total: __game.state.starsTotal, hint: __game.state.hint };
  })()`);
  check('tower challenge opens', r.challenge === 'tower' && r.total === 1, `total=${r.total}`);
  await step(120);
  r = await cdp.eval(`(() => {
    // A crate column next to the scaffold: is the high star reachable?
    const tops = [];
    for (let i = 0; i < 6; i += 1) { const b = __game.spawnBox(600, 596 - i * 64); tops.push(b.id); }
    return { ids: tops };
  })()`);
  await step(180);
  r2 = await cdp.eval(`(() => {
    const bs = __game.physics.bodies.filter((b) => [${r.ids.join(',')}].includes(b.id));
    const top = Math.min(...bs.map((b) => b.y));
    return { top: top.toFixed(0), count: bs.length };
  })()`);
  check('tower crate column stacks up toward the star', r2.count === 6 && r2.top < 340, `top y=${r2.top}, bodies=${r2.count}`);
  await cdp.eval(`(() => { __game.spawnBomb(620, 250); })()`);
  await step(240);
  r = await cdp.eval(`(() => ({ complete: __game.state.complete, text: __game.state.completeText }))()`);
  check('tower win branch (star blasted down)', r.complete === true, r.text || 'not complete');

  // 6. Catapult: the ball waits at the top of the ramp, held by the static
  // stop block; removing the stop releases it and it smashes the tower.
  // (In the real game the player grabs the ball and throws it, or drops a
  // crate on it — the test removes the stop, the equivalent release.)
  r = await cdp.eval(`(() => {
    __game.loadChallenge('catapult');
    const ball = __game.physics.bodies.find((b) => b.kind === 'circle' && b.color === '#e5534b' && b.r === 22);
    return { ballX: ball.x, ballY: ball.y, ballId: ball.id };
  })()`);
  await step(180);
  r2 = await cdp.eval(`(() => {
    const ball = __game.physics.bodies.find((b) => b.id === ${r.ballId});
    return { ballX: ball.x, ballY: ball.y };
  })()`);
  check('catapult ball waits on the ramp, held by the stop', r2.ballX > 1040 && r2.ballX < 1100 && r2.ballY > 280 && r2.ballY < 380, `ball=(${r2.ballX.toFixed(0)},${r2.ballY.toFixed(0)})`);
  await cdp.eval(`(() => {
    const stop = __game.physics.bodies.find((b) => b.label === 'stop');
    if (stop) __game.physics.removeBody(stop);
  })()`);
  let minX = 1075;
  let starsHit = 0;
  for (let i = 0; i < 16; i += 1) {
    await step(30);
    const s = await cdp.eval(`(() => {
      const ball = __game.physics.bodies.find((b) => b.id === ${r.ballId});
      return { x: ball ? ball.x : -1, stars: __game.state.stars };
    })()`);
    if (s.x > 0) minX = Math.min(minX, s.x);
    starsHit = Math.max(starsHit, s.stars);
  }
  check('catapult ball rolls down and left after release', minX < 750, `ball min x=${minX.toFixed(0)} (start 1075)`);
  check('catapult ball smashes the tower stars', starsHit >= 1, `stars hit=${starsHit}`);

  // 7. Protect: bombs rain, star falling fails, a roofed star survives 20s.
  r = await cdp.eval(`(() => {
    __game.loadChallenge('protect');
    return { total: __game.state.starsTotal };
  })()`);
  check('protect challenge opens', r.total === 1, `total=${r.total}`);
  await step(150);
  r = await cdp.eval(`(() => ({ bombs: __game.physics.bodies.filter((b) => b.label === 'bomb').length }))()`);
  check('protect bombs rain down', r.bombs >= 1, `live bombs=${r.bombs}`);
  // Protect failure path: a star that ends up on the ground means failure.
  // The star is placed off the pedestal in mid-air (as if blasted off it)
  // and must be marked failed once it lands. This is the deterministic form
  // of the check: triggering it with a real bomb is chaotic — the planted
  // bomb rolls into the star and only shoves it around the pedestal, and
  // whether the rain bombs then knock it off depends on their random
  // sequence — so a bomb-based assertion flipped between runs.
  // (The unshielded 20s rain itself is not asserted to fail: the star can
  // legitimately survive it when the bombs miss. The 20s survival path is
  // covered by the roof test below.)
  await cdp.eval(`(() => {
    __game.loadChallenge('protect');
    const star = __game.physics.bodies.find((b) => b.isTarget);
    star.x = 800; star.y = 540; star.vx = 0; star.vy = 0;
    return 1;
  })()`);
  await step(60);
  r = await cdp.eval(`(() => ({ failed: __game.state.failed, complete: __game.state.complete }))()`);
  check('protect star on the ground means failure', r.failed === true && r.complete === false, `failed=${r.failed} complete=${r.complete}`);
  // With a wide roof: three-crate pillars + two roof layers well above the star.
  await cdp.eval(`(() => {
    __game.loadChallenge('protect');
    __game.spawnBox(560, 596); __game.spawnBox(560, 544); __game.spawnBox(560, 492);
    __game.spawnBox(760, 596); __game.spawnBox(760, 544); __game.spawnBox(760, 492);
    __game.spawnPlank(530, 456, 790, 456);
    __game.spawnPlank(530, 442, 790, 442);
  })()`);
  await step(1350);
  r = await cdp.eval(`(() => ({ failed: __game.state.failed, complete: __game.state.complete, text: __game.state.completeText, elapsed: __game.state.elapsed.toFixed(1) }))()`);
  check('protect with a roof survives 20s', r.complete === true && r.failed === false, r.text || `failed=${r.failed} elapsed=${r.elapsed}`);

  // ---- B stage: undo, slow-mo, plank stress fracture ----
  // Shot mode, so the rAF loop does not step the world between our driven
  // steps: the fracture scenarios are fully deterministic here.
  await cdp.navigate(`${GAME}?shot=start&seed=1`);
  await sleep(800);

  // 10. Undo: 3 planks placed (snapshot before each, as main.js does) then
  // 3 undos remove them one by one and restore the plank count.
  r = await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    for (const [x1, x2] of [[300, 500], [600, 800], [900, 1100]]) {
      __game.snapshot();
      __game.spawnPlank(x1, 600, x2, 600);
    }
    return { planks: __game.physics.bodies.filter((b) => b.material === 'wood').length, used: __game.state.planksUsed, hist: __game.historyLength() };
  })()`);
  check('undo setup: 3 planks placed', r.planks === 3 && r.used === 3 && r.hist === 3, `planks=${r.planks} used=${r.used} hist=${r.hist}`);
  const undoCounts = [];
  for (let i = 0; i < 3; i += 1) {
    const u = await cdp.eval(`(() => {
      __game.undo();
      return {
        planks: __game.physics.bodies.filter((b) => b.material === 'wood').length,
        used: __game.state.planksUsed,
      };
    })()`);
    undoCounts.push(u.planks);
  }
  check('undo removes planks one by one', undoCounts.join(',') === '2,1,0', `counts=${undoCounts.join(',')}`);
  r = await cdp.eval(`(() => ({ used: __game.state.planksUsed, hist: __game.historyLength() }))()`);
  check('undo restores plank count', r.used === 0 && r.hist === 0, `used=${r.used} hist=${r.hist}`);

  // 11. Undo after clear restores the field; undo on an empty stack is a
  // safe no-op with a message, not an error.
  await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    __game.snapshot(); __game.spawnPlank(300, 600, 500, 600);
    __game.snapshot(); __game.spawnPlank(600, 600, 800, 600);
    __game.snapshot(); __game.clearField();
    return 1;
  })()`);
  r = await cdp.eval(`(() => {
    __game.undo();
    return {
      planks: __game.physics.bodies.filter((b) => b.material === 'wood').length,
      used: __game.state.planksUsed,
    };
  })()`);
  check('undo after clear restores planks', r.planks === 2 && r.used === 2, `planks=${r.planks} used=${r.used}`);
  r = await cdp.eval(`(() => {
    __game.loadChallenge('free'); // fresh challenge clears the history
    const ok = __game.undo();
    return { ok, msg: __game.state.message };
  })()`);
  check('undo on empty stack is a safe no-op', r.ok === false && r.msg === 'Nothing to undo', `ok=${r.ok} msg="${r.msg}"`);

  // 12. Slow-mo: the button toggles timeScale 1 <-> 0.25 and the label
  // follows; KeyT does the same, and Ctrl+Z undoes from the keyboard.
  r = await cdp.eval(`(() => {
    const btn = document.getElementById('btn-slowmo');
    btn.click();
    const slow = { scale: window.__getTimeScale(), label: btn.textContent };
    btn.click();
    const normal = { scale: window.__getTimeScale(), label: btn.textContent };
    return { slow, normal };
  })()`);
  check('slow-mo button toggles 0.25x', r.slow.scale === 0.25 && r.slow.label.includes('Normal'), `scale=${r.slow.scale} label="${r.slow.label}"`);
  check('slow-mo button toggles back to 1x', r.normal.scale === 1 && r.normal.label.includes('Slow-mo'), `scale=${r.normal.scale} label="${r.normal.label}"`);
  r = await cdp.eval(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' }));
    const slow = window.__getTimeScale();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' }));
    return { slow, back: window.__getTimeScale() };
  })()`);
  check('KeyT toggles slow motion', r.slow === 0.25 && r.back === 1, `slow=${r.slow} back=${r.back}`);
  r = await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    __game.snapshot(); __game.spawnPlank(300, 600, 500, 600);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true }));
    return { planks: __game.physics.bodies.filter((b) => b.material === 'wood').length };
  })()`);
  check('Ctrl+Z undoes from the keyboard', r.planks === 0, `planks=${r.planks}`);

  // 13a. Fracture trio 1/3 — bridge: cargo at 320px/s crosses without
  // breaking the plank (threshold 250; bridge peak < 30).
  await cdp.eval(`(() => {
    __game.loadChallenge('bridge');
    __game.spawnPlank(660, 617, 940, 617);
    __game.launchCargo();
    return 1;
  })()`);
  await step(300);
  r = await cdp.eval(`(() => {
    const planks = __game.physics.bodies.filter((b) => b.kind === 'rect' && b.material === 'wood' && !b.isStatic);
    return { complete: __game.state.complete, widths: planks.map((b) => Math.round(b.w)) };
  })()`);
  check('fracture: bridge cargo never breaks a plank', r.complete === true && r.widths.includes(280), `complete=${r.complete} widths=${r.widths}`);

  // 13b. Fracture trio 2/3 — knockdown tower settles 5s without breaking.
  await cdp.eval(`(() => { __game.loadChallenge('knockdown'); return 1; })()`);
  await step(300);
  r = await cdp.eval(`(() => {
    const planks = __game.physics.bodies.filter((b) => b.kind === 'rect' && b.material === 'wood' && !b.isStatic);
    return { widths: planks.map((b) => Math.round(b.w)) };
  })()`);
  check('fracture: settled tower never breaks a plank', r.widths.join(',') === '190,120', `widths=${r.widths}`);

  // 13c. Fracture trio 3/3 — a bomb touching a plank splits it in two.
  await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    __game.spawnPlank(400, 617, 700, 617);
    __game.spawnBomb(550, 595);
    return 1;
  })()`);
  await step(300);
  r = await cdp.eval(`(() => {
    const planks = __game.physics.bodies.filter((b) => b.kind === 'rect' && b.material === 'wood' && !b.isStatic);
    return { widths: planks.map((b) => Math.round(b.w)) };
  })()`);
  check('fracture: bomb touching a plank splits it in two', r.widths.join(',') === '140,140', `widths=${r.widths}`);

  // 13d. Knockdown: a bomb planted on the tower splits at least one plank.
  await cdp.eval(`(() => {
    __game.loadChallenge('knockdown');
    __game.spawnBomb(660, 486);
    return 1;
  })()`);
  await step(300);
  r = await cdp.eval(`(() => {
    const planks = __game.physics.bodies.filter((b) => b.kind === 'rect' && b.material === 'wood' && !b.isStatic);
    return { count: planks.length, widths: planks.map((b) => Math.round(b.w)) };
  })()`);
  check('fracture: bomb on the knockdown tower splits a plank', r.count > 2, `count=${r.count} widths=${r.widths}`);

  // 13e. Stress is recorded: a box dropped on a plank shows stress > 0.05
  // at some sampled step (the red tint the renderer draws comes from it).
  r = await cdp.eval(`(() => {
    __game.loadChallenge('free');
    __game.physics.clearAll();
    __game.spawnPlank(400, 617, 800, 617);
    let max = 0;
    for (let drop = 0; drop < 5; drop += 1) {
      const box = __game.spawnBox(600, 540);
      for (let i = 0; i < 90; i += 1) {
        __game.step();
        const p = __game.physics.bodies.find((b) => b.kind === 'rect' && b.material === 'wood' && !b.isStatic);
        if (p) max = Math.max(max, p.stress ?? 0);
      }
      __game.physics.removeBody(box);
    }
    return { maxStress: max };
  })()`);
  check('stress: dropped box stresses the plank (tint source)', r.maxStress > 0.05, `maxStress=${r.maxStress.toFixed(3)}`);

  // 8. Frame rate on the free scene.
  await cdp.navigate(GAME);
  await sleep(800);
  const fps = await cdp.eval(`new Promise((res) => {
    let n = 0; const t0 = performance.now();
    function f() { n += 1; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }
    requestAnimationFrame(f);
  })`);
  check('runs near 60fps', fps >= 50, `fps=${fps.toFixed(1)}`);

  // 9. All four ?shot= scenes load without errors.
  for (const shot of ['start', 'play', 'collapse', 'goal']) {
    await cdp.navigate(`${GAME}?shot=${shot}&seed=1`);
    await sleep(1500);
    const ready = await cdp.eval('window.__shotReady === true').catch(() => false);
    check(`shot scene "${shot}" renders`, ready === true);
  }

  check('no console errors during tests', errors.length === 0, errors.slice(0, 3).join(' | '));
  cdp.close();
} catch (e) {
  console.log(`FAIL  harness error — ${e.message}`);
  results.push({ name: 'harness', ok: false });
} finally {
  chrome.kill();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
if (failed > 0) exitCode = 1;
process.exit(exitCode);
