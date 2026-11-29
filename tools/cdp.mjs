// Minimal CDP driver over Node's built-in WebSocket: launch headless Chrome,
// navigate, dispatch real keyboard input, evaluate JS, capture screenshots.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

export const CHROME = '/opt/meta-chromium/chrome';

// Hatch-managed Chromium refuses to start without a WebGL domain policy file.
// The game is 2D canvas and never uses WebGL; any valid (registrable-domain)
// policy lets the browser boot. 'localhost' is rejected as non-registrable,
// so the file lists example.com.
const POLICY_FILE = new URL('./webgl-policy.txt', import.meta.url).pathname;
const POLICY_SHA = createHash('sha256').update(readFileSync(POLICY_FILE)).digest('hex');

export async function waitForDebugger(port, tries = 50) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error(`Chrome debugger did not come up on port ${port}`);
}

export function launchChrome(port, userDataDir) {
  const child = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-sandbox',
    '--disable-gpu',
    '--disable-features=LocalNetworkAccessChecks',
    '--allow-file-access-from-files',
    '--window-size=1280,720',
    '--hide-scrollbars',
    `--user-data-dir=${userDataDir}`,
    '--autoplay-policy=no-user-gesture-required',
    `--hatch-webgl-allowed-domains-file=${POLICY_FILE}`,
    `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA}`,
    'about:blank',
  ], { stdio: 'ignore' });
  return child;
}

export class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const h of this.handlers) h(msg.method, msg.params);
      }
    };
  }

  onEvent(handler) { this.handlers.push(handler); }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page eval failed: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  }

  async keyDown(code, key) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key });
  }

  async keyUp(code, key) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
  }

  async tap(code, key, holdMs = 60) {
    await this.keyDown(code, key);
    await sleep(holdMs);
    await this.keyUp(code, key);
  }

  async holdKey(code, key, ms) {
    await this.keyDown(code, key);
    await sleep(ms);
    await this.keyUp(code, key);
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
  }

  async screenshot(path, quality = 85) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'jpeg', quality });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(path, Buffer.from(data, 'base64'));
  }

  /** Force a true 1280x720 viewport: headless window size includes browser UI. */
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

/** Open a fresh page target on the debugger and return a connected CDP client. */
export async function newPage(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  return cdp;
}

export { sleep };
