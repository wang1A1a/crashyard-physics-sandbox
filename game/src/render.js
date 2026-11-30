// Drawing only: the world's state in, pixels out. The 1280x720 playfield is
// scaled to fit the window and centred. Materials get their own look — wood
// grain, crate crosses, wheel spokes, gold stars — plus shadows, particles,
// impact dust and the goal flag, so a still frame reads as a built scene.
import { FIELD, FONT, PALETTE } from './config.js';
import { bodyVertices } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function starPath(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, w: 0, h: 0 };
  const clouds = [
    { x: 120, y: 90, s: 1.1, v: 6 }, { x: 480, y: 60, s: 0.8, v: 9 },
    { x: 820, y: 120, s: 1.3, v: 5 }, { x: 1120, y: 70, s: 0.9, v: 8 },
  ];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
    view.w = width;
    view.h = height;
  }

  function toField(cx, cy) {
    return { x: (cx - view.x) / view.scale, y: (cy - view.y) / view.scale };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`.trim());
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function drawSky(elapsed) {
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun.
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(1120, 96, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 243, 176, 0.35)';
    ctx.beginPath(); ctx.arc(1120, 96, 52, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds (position from elapsed time, so shots are deterministic).
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const c of clouds) {
      const x = ((c.x + elapsed * c.v) % 1400) - 60;
      ctx.beginPath();
      ctx.ellipse(x, c.y, 52 * c.s, 18 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * c.s, c.y + 6, 36 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 36 * c.s, c.y + 7, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hills.
    ctx.fillStyle = PALETTE.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.quadraticCurveTo(320, 470, 640, FIELD.groundY);
    ctx.quadraticCurveTo(960, 500, 1280, FIELD.groundY);
    ctx.lineTo(1280, FIELD.groundY); ctx.lineTo(0, FIELD.groundY);
    ctx.fill();
    ctx.fillStyle = PALETTE.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.quadraticCurveTo(420, 540, 840, FIELD.groundY);
    ctx.quadraticCurveTo(1080, 560, 1280, FIELD.groundY);
    ctx.lineTo(1280, FIELD.groundY); ctx.lineTo(0, FIELD.groundY);
    ctx.fill();
  }

  function drawGround(gap) {
    const gy = FIELD.groundY;
    ctx.fillStyle = PALETTE.ground;
    if (!gap) {
      ctx.fillRect(0, gy, FIELD.width, FIELD.height - gy);
    } else {
      ctx.fillRect(0, gy, gap.x0, FIELD.height - gy);
      ctx.fillRect(gap.x1, gy, FIELD.width - gap.x1, FIELD.height - gy);
      // The pit: dark, with hazard stripes on both lips.
      ctx.fillStyle = '#241608';
      ctx.fillRect(gap.x0, gy, gap.x1 - gap.x0, FIELD.height - gy);
      ctx.fillStyle = '#ffd23f';
      for (let x = gap.x0 - 26; x < gap.x0; x += 13) { ctx.fillRect(x, gy, 6, 10); }
      for (let x = gap.x1; x < gap.x1 + 26; x += 13) { ctx.fillRect(x, gy, 6, 10); }
    }
    // Grass strip on top of the ground.
    ctx.fillStyle = PALETTE.grass;
    if (!gap) ctx.fillRect(0, gy, FIELD.width, 10);
    else {
      ctx.fillRect(0, gy, gap.x0, 10);
      ctx.fillRect(gap.x1, gy, FIELD.width - gap.x1, 10);
    }
    // Dirt speckles.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 20; x < FIELD.width; x += 64) {
      ctx.fillRect(x, gy + 26, 18, 5);
      ctx.fillRect(x + 30, gy + 58, 12, 4);
    }
  }

  function drawShadow(b) {
    const gy = FIELD.groundY;
    const h = Math.max(0, gy - (b.y + (b.kind === 'circle' ? b.r : b.h / 2)));
    const alpha = Math.max(0.04, 0.28 - h / 1400);
    const w = (b.kind === 'circle' ? b.r : b.w / 2) * 1.1;
    ctx.fillStyle = `rgba(20, 20, 30, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(b.x, gy + 6, w, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCircleBody(b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.isTarget) {
      // Gold star target.
      ctx.shadowColor = 'rgba(242, 201, 76, 0.8)';
      ctx.shadowBlur = 14;
      starPath(ctx, 0, 0, b.r + 4, b.angle * 0.4);
      ctx.fillStyle = PALETTE.gold;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2;
      ctx.strokeStyle = PALETTE.goldDark;
      ctx.stroke();
      starPath(ctx, 0, 0, b.r * 0.45, 0);
      ctx.fillStyle = '#fff3b0';
      ctx.fill();
      ctx.restore();
      return;
    }
    if (b.label === 'wheel' || b.isCargo) {
      // Tyre, hub and spokes.
      ctx.fillStyle = b.isCargo ? '#8a6d1a' : '#2b2f36';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = b.isCargo ? PALETTE.gold : '#8fa3b8';
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.72, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = b.isCargo ? '#8a6d1a' : '#2b2f36';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i += 1) {
        const a = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * b.r * 0.68, Math.sin(a) * b.r * 0.68);
        ctx.stroke();
      }
      ctx.fillStyle = '#f4f7fa';
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (b.label === 'bomb') {
      ctx.fillStyle = PALETTE.bomb;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(-b.r * 0.3, -b.r * 0.35, b.r * 0.3, 0, Math.PI * 2); ctx.fill();
      // Fuse spark and countdown ring.
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -b.r); ctx.quadraticCurveTo(8, -b.r - 10, 14, -b.r - 6); ctx.stroke();
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath(); ctx.arc(14, -b.r - 6, 3.5 + Math.sin(b.fuse * 20) * 1.5, 0, Math.PI * 2); ctx.fill();
      if (b.fuse > 0) {
        ctx.strokeStyle = '#ff6b35';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, b.r + 6, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (1 - b.fuse / 1.5))); ctx.stroke();
      }
      ctx.restore();
      return;
    }
    if (b.label === 'rocket') {
      // Rocket body, nose up.
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#e8eef4';
      roundRect(ctx, -9, -18, 18, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#e5534b';
      ctx.beginPath(); ctx.moveTo(-9, -18); ctx.lineTo(0, -30); ctx.lineTo(9, -18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4fc3f7';
      ctx.beginPath(); ctx.arc(0, -6, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e5534b';
      ctx.beginPath(); ctx.moveTo(-9, 8); ctx.lineTo(-16, 16); ctx.lineTo(-9, 14); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, 8); ctx.lineTo(16, 16); ctx.lineTo(9, 14); ctx.closePath(); ctx.fill();
      if (b.thrust > 0) {
        ctx.fillStyle = '#ff9f1c';
        ctx.beginPath(); ctx.moveTo(-7, 12); ctx.lineTo(0, 34 + Math.random() * 8); ctx.lineTo(7, 12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.moveTo(-4, 12); ctx.lineTo(0, 26); ctx.lineTo(4, 12); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      return;
    }
    // Plain rubber ball: coloured, with a highlight and a seam.
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.62, 0.4, 2.2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(-b.r * 0.35, -b.r * 0.4, b.r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawRectBody(b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    const hw = b.w / 2;
    const hh = b.h / 2;
    if (b.material === 'crate') {
      ctx.fillStyle = PALETTE.crate;
      ctx.fillRect(-hw, -hh, b.w, b.h);
      ctx.strokeStyle = '#8a5a2a';
      ctx.lineWidth = 3;
      ctx.strokeRect(-hw + 2, -hh + 2, b.w - 4, b.h - 4);
      ctx.beginPath();
      ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh);
      ctx.stroke();
      ctx.fillStyle = '#8a5a2a';
      for (const [nx, ny] of [[-hw + 6, -hh + 6], [hw - 6, -hh + 6], [-hw + 6, hh - 6], [hw - 6, hh - 6]]) {
        ctx.beginPath(); ctx.arc(nx, ny, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.material === 'stone') {
      ctx.fillStyle = PALETTE.stone;
      ctx.fillRect(-hw, -hh, b.w, b.h);
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(-hw, -hh, b.w, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      for (let i = 0; i < b.w / 34; i += 1) ctx.fillRect(-hw + 10 + i * 34, -hh + 8 + (i % 2) * 5, 5, 3);
    } else {
      // Wood plank / shelf: grain along its length.
      ctx.fillStyle = b.color;
      roundRect(ctx, -hw, -hh, b.w, b.h, 5);
      ctx.fill();
      ctx.strokeStyle = PALETTE.woodDark;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120, 70, 20, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -2); ctx.lineTo(hw - 6, -2);
      ctx.moveTo(-hw + 6, 3); ctx.lineTo(hw - 6, 3);
      ctx.stroke();
      ctx.fillStyle = PALETTE.woodDark;
      ctx.beginPath(); ctx.arc(-hw + 7, 0, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(hw - 7, 0, 2, 0, Math.PI * 2); ctx.fill();
      // Stress tint: a plank under load flushes red, and a nearly-breaking
      // one shows a jagged crack along its midline. Colour only — the
      // physics behind stress is what decides a fracture.
      const stress = b.stress ?? 0;
      if (stress > 0.05) {
        ctx.fillStyle = `rgba(255, 60, 20, ${stress * 0.5})`;
        roundRect(ctx, -hw, -hh, b.w, b.h, 5);
        ctx.fill();
      }
      if (stress > 0.7) {
        ctx.strokeStyle = 'rgba(60, 10, 0, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw + 4, 0);
        const n = 5;
        for (let i = 1; i < n; i += 1) {
          const x = -hw + 4 + ((b.w - 8) * i) / n;
          ctx.lineTo(x, i % 2 === 0 ? -3 : 3);
        }
        ctx.lineTo(hw - 4, 0);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawConstraint(c) {
    const a = c.a;
    const b = c.b;
    if (a.dead || b.dead) return;
    const ca = Math.cos(a.angle);
    const sa = Math.sin(a.angle);
    const ax = a.x + c.ax * ca - c.ay * sa;
    const ay = a.y + c.ax * sa + c.ay * ca;
    const cb = Math.cos(b.angle);
    const sb = Math.sin(b.angle);
    const bx = b.x + c.bx * cb - c.by * sb;
    const by = b.y + c.bx * sb + c.by * cb;
    if (c.kind === 'spring') {
      ctx.strokeStyle = '#ff8fd1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const n = 7;
      for (let i = 0; i <= n; i += 1) {
        const t = i / n;
        const px = ax + (bx - ax) * t;
        const py = ay + (by - ay) * t + (i % 2 === 0 ? 0 : 8) * Math.sin(t * Math.PI);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      const sag = Math.max(0, Math.hypot(bx - ax, by - ay) - c.rest) * 0.4 + 6;
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
      ctx.stroke();
    }
  }

  function drawParticles(particles) {
    for (const p of particles.list) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const t of particles.texts) {
      ctx.globalAlpha = Math.max(0, 1 - t.life / t.max);
      text(t.text, t.x, t.y, 22, t.color, 'center', '700');
    }
    ctx.globalAlpha = 1;
  }

  function drawGoal(goal, elapsed) {
    if (!goal) return;
    const x = goal.x0 + 30;
    const gy = FIELD.groundY;
    ctx.fillStyle = 'rgba(255, 210, 63, 0.14)';
    ctx.fillRect(goal.x0, gy - 150, goal.x1 - goal.x0, 150);
    ctx.strokeStyle = '#8a5a2a';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - 130); ctx.stroke();
    const wave = Math.sin(elapsed * 5) * 6;
    ctx.fillStyle = '#e5534b';
    ctx.beginPath();
    ctx.moveTo(x, gy - 130);
    ctx.lineTo(x + 52, gy - 118 + wave);
    ctx.lineTo(x, gy - 104);
    ctx.closePath();
    ctx.fill();
    text('GOAL 终点', x + 26, gy - 140, 18, '#e5534b', 'center', '700');
  }

  function drawGhost(input) {
    if (input.plankDrag) {
      const d = input.plankDrag;
      const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
      if (len >= 10) {
        ctx.save();
        ctx.translate((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2);
        ctx.rotate(Math.atan2(d.y2 - d.y1, d.x2 - d.x1));
        ctx.fillStyle = 'rgba(201, 143, 78, 0.55)';
        roundRect(ctx, -Math.min(len, 280) / 2, -7, Math.min(len, 280), 14, 5);
        ctx.fill();
        ctx.restore();
        text(`${Math.round(Math.min(len, 280))} px`, d.x2 + 10, d.y2 - 10, 16, '#fff', 'left', '700');
      }
    }
    if (input.linkPending) {
      const p = input.linkPending;
      ctx.strokeStyle = p.tool === 'spring' ? '#ff8fd1' : '#5a4632';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(input.mouse.x, input.mouse.y); ctx.stroke();
      ctx.setLineDash([]);
      text(`Click a second body to link (${p.tool})`, input.mouse.x + 12, input.mouse.y - 12, 15, '#fff', 'left', '700');
    }
    if (input.tool === 'grab' && input.mouse.inside) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(input.mouse.x, input.mouse.y, 12, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawPanel(title, lines, prompt, opts = {}) {
    const w = opts.w ?? 800;
    const baseH = opts.baseH ?? 150;
    const h = baseH + lines.length * 34;
    const x = opts.x ?? (FIELD.width - w) / 2;
    const y = opts.y ?? (FIELD.height - h) / 2;
    const titleSize = opts.titleSize ?? 46;
    const cx = x + w / 2;
    ctx.fillStyle = 'rgba(16, 22, 32, 0.88)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(title, cx, y + 64, titleSize, PALETTE.text, 'center', '800');
    lines.forEach((line, i) => text(line, cx, y + 108 + i * 34, 20, PALETTE.muted, 'center'));
    text(prompt, cx, y + h - 28, 20, PALETTE.accent, 'center', '700');
  }

  function draw(game, input, screen) {
    const { state, physics, particles } = game;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#11141b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sh = physics.shake;
    const sx = sh > 0 ? (Math.sin(state.elapsed * 61) * sh) / 2 : 0;
    const sy = sh > 0 ? (Math.cos(state.elapsed * 53) * sh) / 2 : 0;
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x + sx * view.scale, view.y + sy * view.scale);
    drawSky(state.elapsed);
    drawGround(physics.getGap());
    drawGoal(state.goal, state.elapsed);
    for (const b of physics.bodies) if (!b.isStatic) drawShadow(b);
    for (const b of physics.bodies) {
      if (b.kind === 'circle') drawCircleBody(b);
      else drawRectBody(b);
    }
    for (const c of physics.constraints) drawConstraint(c);
    drawParticles(particles);
    drawGhost(input);
    // In-world hint strip at the top of the field, under the DOM bar.
    // Hidden on the title screen: the title panel already occupies the
    // top-left, and the strip would overlap it.
    if (screen !== SCREEN_TITLE && state.messageTimer > 0 && state.message) {
      ctx.fillStyle = 'rgba(16, 22, 32, 0.75)';
      const w = Math.min(860, 40 + state.message.length * 9);
      roundRect(ctx, (FIELD.width - w) / 2, 64, w, 36, 10);
      ctx.fill();
      text(state.message, FIELD.width / 2, 89, 18, PALETTE.text, 'center', '600');
    }
    if (screen === SCREEN_TITLE) {
      // Small panel tucked in the top-left corner so the living yard —
      // and the swinging pendulum — stay visible in the middle.
      drawPanel('CRASHYARD 撞击工场', [
        'Build towers, bridges and wild machines — then knock them down.',
        '搭建高塔、桥梁和疯狂机器，再把它们推倒！',
      ], 'Click anywhere or press Space to play 点击开始', { x: 24, y: 24, w: 620, baseH: 136, titleSize: 40 });
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused 已暂停', ['The world is holding its breath.', 'Press P / Space to resume'], '按 P 或空格继续');
    } else if (state.complete && state.completeText) {
      ctx.fillStyle = 'rgba(16, 22, 32, 0.82)';
      const w = 680;
      roundRect(ctx, (FIELD.width - w) / 2, 120, w, 92, 14);
      ctx.fill();
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      text('★ CHALLENGE COMPLETE 挑战完成 ★', FIELD.width / 2, 158, 24, PALETTE.accent, 'center', '800');
      text(state.completeText, FIELD.width / 2, 192, 18, PALETTE.text, 'center');
    }
    // Bodies touching a wall are drawn by the loop; expose vertices for debugging? no.
    void bodyVertices;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField, resize };
}
