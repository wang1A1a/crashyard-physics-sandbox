// Crashyard — tuning, palette and tool list in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 622 };

/** Fixed simulation step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Gravity in px/s^2 at scale 1 (Earth). Moon and Jupiter multiply it. */
export const GRAVITY = 980;

export const GRAVITY_MODES = [
  { id: 'moon', label: 'Moon 月球', scale: 0.35 },
  { id: 'earth', label: 'Earth 地球', scale: 1 },
  { id: 'jupiter', label: 'Jupiter 木星', scale: 1.9 },
];

export const MAX_BODIES = 140;
export const MAX_PARTICLES = 420;

export const TOOLS = [
  { id: 'grab', key: '1', label: 'Grab 抓取', hint: 'Drag bodies, throw them' },
  { id: 'ball', key: '2', label: 'Ball 球', hint: 'Click to drop a rubber ball' },
  { id: 'box', key: '3', label: 'Box 箱子', hint: 'Click to drop a wooden crate' },
  { id: 'plank', key: '4', label: 'Plank 木板', hint: 'Drag to lay a plank, any angle' },
  { id: 'wheel', key: '5', label: 'Wheel 轮子', hint: 'Click to drop a rolling wheel' },
  { id: 'spring', key: '6', label: 'Spring 弹簧', hint: 'Click two bodies to link them' },
  { id: 'rope', key: '7', label: 'Rope 绳索', hint: 'Click two bodies to tie them' },
  { id: 'bomb', key: '8', label: 'Bomb 炸弹', hint: 'Click to plant a bomb (1.5s fuse)' },
  { id: 'rocket', key: '9', label: 'Rocket 推进器', hint: 'Click to launch a rocket' },
  { id: 'erase', key: '0', label: 'Erase 橡皮', hint: 'Click a body to remove it' },
];

export const CHALLENGES = [
  { id: 'free', label: '自由搭建', blurb: 'Build anything. Knock the gold stars off their shelf.' },
  { id: 'knockdown', label: '推倒挑战', blurb: 'Knock all 5 stars off the tower. Balls and bombs are free.' },
  { id: 'bridge', label: '搭桥挑战', blurb: 'Span the gap with planks, then press LAUNCH and roll the golden wheel to the flag.' },
  { id: 'tower', label: '高塔挑战', blurb: 'Stack crates and planks to reach the high star. Use as little as you can.' },
  { id: 'catapult', label: '投石机', blurb: 'Drop weight on the short arm, fling the ball at the far tower!' },
  { id: 'protect', label: '护星挑战', blurb: 'Bombs are falling! Shield the gold star for 20 seconds!' },
];

export const PALETTE = {
  skyTop: '#7ec8f2',
  skyMid: '#bfe6f7',
  skyLow: '#ffe9b8',
  hillFar: '#9ccb8e',
  hillNear: '#7fb069',
  groundTop: '#8a5a33',
  ground: '#6b4423',
  groundDeep: '#4e2f16',
  grass: '#5da24a',
  wood: '#c98f4e',
  woodDark: '#a06a2e',
  woodLight: '#e0aa68',
  crate: '#d9a05b',
  metal: '#8fa3b8',
  metalDark: '#5d7086',
  rubber: '#e5534b',
  rubberDark: '#a8322c',
  stone: '#9a9aa5',
  gold: '#f2c94c',
  goldDark: '#c79a1e',
  bomb: '#2b2f36',
  rocket: '#e8eef4',
  panel: 'rgba(20, 28, 38, 0.82)',
  panelEdge: 'rgba(255,255,255,0.16)',
  text: '#f4f7fa',
  muted: '#b9c4d0',
  accent: '#ffd23f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
