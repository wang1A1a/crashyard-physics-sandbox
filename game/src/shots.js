// The screenshot scenes behind ?shot=start|play|collapse|goal. Each one plays
// the real rules forward from a fresh challenge for a fixed number of steps,
// so the frame is what a short game really looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { makeCircle } from './physics.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function runSteps(game, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) game.step();
}

/**
 * Set `game` to the named scene and return the screen to draw over it.
 * start: title over a settled free-play yard.
 * play: a ball mid-flight at the knockdown tower.
 * collapse: the tower just after a bomb went off, stars on the ground.
 * goal: the cargo wheel mid-way across a plank bridge.
 */
export function stageShot(name, game) {
  if (name === 'play') {
    game.loadChallenge('knockdown');
    const ball = makeCircle(280, 430, 24, { material: 'rubber', color: '#e5534b', restitution: 0.62, friction: 0.4, vx: 560, vy: -120 });
    game.physics.addBody(ball);
    const ball2 = makeCircle(220, 380, 20, { material: 'rubber', color: '#4fc3f7', restitution: 0.62, friction: 0.4, vx: 480, vy: -60 });
    game.physics.addBody(ball2);
    runSteps(game, 1.1);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'collapse') {
    game.loadChallenge('knockdown');
    game.spawnBomb(660, 520);
    game.spawnBall(300, 420);
    runSteps(game, 4.2);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    game.loadChallenge('bridge');
    // One long plank resting on both lips of the gap, nearly flush with the
    // ground so the cargo wheel rolls straight across it.
    game.spawnPlank(660, 617, 940, 617);
    game.spawnPlank(500, 560, 560, 610);
    game.launchCargo();
    runSteps(game, 2.6);
    return { screen: SCREEN_PLAY };
  }
  // start (and any other name): a settled free-play yard under the title panel.
  game.loadChallenge('free');
  runSteps(game, 3);
  return { screen: SCREEN_TITLE };
}
