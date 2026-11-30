// Tiny synthesized sound effects with WebAudio: no audio files, no network.
// Everything is an oscillator or filtered noise burst, created on first use
// (browsers only allow audio after a user gesture).
export function createAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
    const c = ensure();
    if (!c || muted) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur + 0.02);
  }

  function noise(dur, vol = 0.2, freq = 800) {
    const c = ensure();
    if (!c || muted) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    click() { tone(660, 0.06, 'square', 0.05); },
    spawn() { tone(420, 0.08, 'triangle', 0.08, 220); },
    thud(strength) {
      const v = Math.min(0.25, 0.05 + strength / 2500);
      noise(0.09, v, 420);
      tone(90, 0.1, 'sine', v, -40);
    },
    clack() { noise(0.05, 0.12, 1800); tone(320, 0.05, 'square', 0.04, -120); },
    crack() { noise(0.15, 0.22, 2400); tone(140, 0.12, 'triangle', 0.1, -70); },
    boom() {
      noise(0.6, 0.4, 300);
      tone(70, 0.55, 'sine', 0.35, -45);
    },
    star() { tone(880, 0.12, 'sine', 0.12); setTimeout(() => tone(1320, 0.16, 'sine', 0.12), 70); },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.14), i * 110));
    },
    launch() { noise(0.35, 0.14, 1200); tone(180, 0.3, 'sawtooth', 0.06, 420); },
  };
}
