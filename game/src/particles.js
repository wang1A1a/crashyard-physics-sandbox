// Particles and floating score popups: pure visual feedback for impacts,
// explosions, goals and stars. The world spawns them; the renderer draws them.
import { MAX_PARTICLES } from './config.js';

export function createParticles(random) {
  const list = [];
  const texts = [];

  function spawn(x, y, opts = {}) {
    const count = opts.count ?? 10;
    for (let i = 0; i < count; i += 1) {
      if (list.length >= MAX_PARTICLES) list.shift();
      const a = random() * Math.PI * 2;
      const speed = (opts.speed ?? 160) * (0.3 + random() * 0.9);
      list.push({
        x, y,
        vx: Math.cos(a) * speed + (opts.vx ?? 0),
        vy: Math.sin(a) * speed - (opts.up ?? 60),
        life: 0,
        max: 0.4 + random() * (opts.life ?? 0.5),
        size: 2 + random() * (opts.size ?? 4),
        color: opts.colors ? opts.colors[Math.floor(random() * opts.colors.length)] : '#ffffff',
        gravity: opts.gravity ?? 500,
      });
    }
  }

  function dust(x, y, strength) {
    spawn(x, y, { count: Math.min(18, 4 + Math.floor(strength / 40)), speed: 120, up: 30, life: 0.6, size: 5, colors: ['#d8c9a8', '#b8a888', '#ffffff'], gravity: 260 });
  }

  function sparks(x, y) {
    spawn(x, y, { count: 14, speed: 260, up: 80, life: 0.4, size: 3, colors: ['#ffd23f', '#ff9f1c', '#ffffff'], gravity: 700 });
  }

  function explosion(x, y) {
    spawn(x, y, { count: 46, speed: 420, up: 120, life: 0.9, size: 6, colors: ['#ff6b35', '#ffd23f', '#ff9f1c', '#5a5a5a', '#ffffff'], gravity: 420 });
    spawn(x, y, { count: 20, speed: 120, up: 200, life: 1.2, size: 8, colors: ['#8a8a8a', '#6a6a6a'], gravity: -60 });
  }

  function confetti(x, y) {
    spawn(x, y, { count: 60, speed: 320, up: 260, life: 1.4, size: 5, colors: ['#ffd23f', '#e5534b', '#4fc3f7', '#7ee081', '#ff8fd1'], gravity: 380 });
  }

  function starBurst(x, y) {
    spawn(x, y, { count: 26, speed: 240, up: 140, life: 0.9, size: 4, colors: ['#ffd23f', '#fff3b0', '#f2c94c'], gravity: 300 });
  }

  function woodChips(x, y) {
    spawn(x, y, { count: 16, speed: 220, up: 90, life: 0.7, size: 4, colors: ['#c98f4e', '#a06a2e', '#e0aa68', '#8a5a2a'], gravity: 700 });
  }

  function trail(x, y, color) {
    if (list.length >= MAX_PARTICLES) return;
    list.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.35, size: 4, color, gravity: 0 });
  }

  function popup(x, y, text, color = '#ffd23f') {
    texts.push({ x, y, text, color, life: 0, max: 1.4 });
  }

  function step(dt) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life += dt;
      if (p.life >= p.max) { list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = texts.length - 1; i >= 0; i -= 1) {
      const t = texts[i];
      t.life += dt;
      t.y -= 34 * dt;
      if (t.life >= t.max) texts.splice(i, 1);
    }
  }

  return { list, texts, spawn, dust, sparks, explosion, confetti, starBurst, woodChips, trail, popup, step };
}
