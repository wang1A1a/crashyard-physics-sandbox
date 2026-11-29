// Take the real gameplay screenshots defined in entry/shots.json.
// Usage: node tools/shoot.mjs
// The game is loaded from file:// with --allow-file-access-from-files
// (localhost is blocked in this environment); the staged frame is whatever
// the real simulation and renderer produce (see game/src/shots.js).
import { statSync, readFileSync } from 'node:fs';
import { launchChrome, newPage, sleep, waitForDebugger } from './cdp.mjs';

const GAME = 'file:///home/hatch/workspace/makefun/physics-sandbox/entry/game/index.html';
const OUT = '/home/hatch/workspace/makefun/physics-sandbox/entry/screenshots';
const shots = JSON.parse(readFileSync('/home/hatch/workspace/makefun/physics-sandbox/entry/shots.json', 'utf8'));

const chrome = launchChrome(9334, '/tmp/chrome-crashyard-shots');
try {
  await waitForDebugger(9334);
  const cdp = await newPage(9334);
  await cdp.setViewport(1280, 720);
  const errors = [];
  cdp.onEvent((method, params) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails?.exception?.description || 'exception');
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  });
  for (const shot of shots) {
    await cdp.navigate(`${GAME}${shot.query}`);
    // Wait for the staged scene to finish painting (shots.js sets __shotReady).
    let ready = false;
    for (let i = 0; i < 40 && !ready; i += 1) {
      await sleep(100);
      ready = await cdp.eval('window.__shotReady === true').catch(() => false);
    }
    await sleep(300);
    const path = `${OUT}/${shot.name}`;
    await cdp.screenshot(path, 85);
    const bytes = statSync(path).size;
    console.log(`${shot.name}: ${(bytes / 1024).toFixed(1)} KiB ${bytes <= 256 * 1024 ? 'OK' : 'TOO BIG'} ${ready ? '' : '(shot not ready!)'}`);
  }
  console.log(errors.length === 0 ? 'no console errors during shots' : `ERRORS: ${errors.join(' | ')}`);
  cdp.close();
} finally {
  chrome.kill();
}
