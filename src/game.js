// P34NUT: a side-scrolling beat 'em up.
// All art is the artist's own SVG files in /art, loaded and rasterised at runtime.
'use strict';
(() => {
  // ---------- constants ----------
  const VH = 360;                       // logical view height (units)
  const GROUND_TOP = 252, GROUND_BOT = 344;
  const LEVEL_W = 4500;
  const GRAV = 1250;
  const FONT = '"Luckiest Guy", Impact, sans-serif';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let VW = 640, scale = 1, dpr = 1, offX = 0, offY = 0;

  const store = {
    get(k, d) { try { const v = localStorage.getItem('p34nut.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('p34nut.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const settings = { grain: store.get('grain', true), sound: store.get('sound', true), music: store.get('music', true) };

  // ---------- helpers ----------
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---------- art ----------
  // anchor (ax, ay) = feet point as a fraction of the artboard; charFrac = character height / artboard height
  const ART = {
    p34nut: { src: 'art/p34nut.svg', ax: 346 / 641.14, ay: 861 / 910.25, charFrac: 812 / 910.25 },
    wicks_runt: { src: 'art/wicksextra-clean.svg', recolor: ['#ba0000', '#d8141b'], ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    wicks_std: { src: 'art/wicksextra-clean.svg', ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    wicks_brute: { src: 'art/wicksextra-clean.svg', recolor: ['#ba0000', '#7c0000'], ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    wicks_yel: { src: 'art/wicksextra-clean.svg', recolor: ['#ba0000', '#d4a800'], ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    wicks_pur: { src: 'art/wicksextra-clean.svg', recolor: ['#ba0000', '#7b2fbf'], ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    wicks_boss: { src: 'art/wicksextra-clean.svg', recolor: ['#ba0000', '#5c0000'], ax: 0.5, ay: 331 / 338.29, charFrac: 306 / 338.29 },
    tree1: { src: 'art/scene/tree1.svg', ax: 0.28, ay: 0.985, charFrac: 1 },
    tree2: { src: 'art/scene/tree2.svg', ax: 0.36, ay: 0.985, charFrac: 1 },
    tree3: { src: 'art/scene/tree3.svg', ax: 0.36, ay: 0.985, charFrac: 1 },
    rock1: { src: 'art/scene/rock1.svg', ax: 0.5, ay: 0.9, charFrac: 1 },
    rock2: { src: 'art/scene/rock2.svg', ax: 0.5, ay: 0.9, charFrac: 1 },
    rock3: { src: 'art/scene/rock3.svg', ax: 0.5, ay: 0.9, charFrac: 1 },
  };

  async function loadSvg(a) {
    const res = await fetch(a.src);
    if (!res.ok) throw new Error('missing ' + a.src);
    let txt = await res.text();
    if (a.recolor) txt = txt.split(a.recolor[0]).join(a.recolor[1]);
    const vb = txt.match(/viewBox="([^"]+)"/);
    const [, , w, h] = vb ? vb[1].trim().split(/[\s,]+/).map(Number) : [0, 0, 300, 300];
    a.vbW = w; a.vbH = h;
    // give the root an explicit size so every browser reports a natural size
    txt = txt.replace(/<svg\b/, `<svg width="${w}" height="${h}"`);
    const url = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' }));
    const img = new Image();
    img.src = url;
    await (img.decode ? img.decode() : new Promise((ok, no) => { img.onload = ok; img.onerror = no; }));
    a.img = img;
  }

  const rasterCache = new Map();
  // Returns a pre-rendered sprite whose character is `charH` units tall.
  function sprite(name, charH) {
    const key = name + '|' + Math.round(charH);
    let s = rasterCache.get(key);
    if (s) return s;
    const a = ART[name];
    const h = charH / a.charFrac, w = h * a.vbW / a.vbH;
    const px = scale * dpr;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * px)); c.height = Math.max(1, Math.ceil(h * px));
    const g = c.getContext('2d');
    if (a.img) g.drawImage(a.img, 0, 0, c.width, c.height);
    const f = document.createElement('canvas'); f.width = c.width; f.height = c.height;
    const fg = f.getContext('2d');
    fg.drawImage(c, 0, 0); fg.globalCompositeOperation = 'source-atop'; fg.fillStyle = '#fff'; fg.fillRect(0, 0, f.width, f.height);
    const gd = document.createElement('canvas'); gd.width = c.width; gd.height = c.height;
    const gg = gd.getContext('2d');
    gg.drawImage(c, 0, 0); gg.globalCompositeOperation = 'source-atop'; gg.fillStyle = '#ffd23a'; gg.fillRect(0, 0, gd.width, gd.height);
    s = { c, flash: f, gold: gd, w, h, ax: a.ax, ay: a.ay };
    rasterCache.set(key, s);
    return s;
  }

  // ---------- sound (tiny WebAudio synth) ----------
  let actx = null;
  function audioInit() {
    if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    decodeMusic();
    decodeSamples();
  }

  // ---------- recorded sound effects (sound/sound_fx) ----------
  // name -> file; a sample, once loaded, replaces the synth sound of the same name
  const SAMPLES = {
    flykick: { url: 'sound/sound_fx/fly-kick.mp3', vol: 0.9 },
    superpunch: { url: 'sound/sound_fx/flying-punch.mp3', vol: 0.9 },
    winner: { url: 'sound/sound_fx/youre-winner.mp3', vol: 1 },
  };
  for (const sm of Object.values(SAMPLES)) fetch(sm.url).then(r => r.ok ? r.arrayBuffer() : null).then(b => { sm.raw = b; decodeSamples(); }).catch(() => {});
  function decodeSamples() {
    if (!actx) return;
    for (const sm of Object.values(SAMPLES)) {
      if (!sm.raw || sm.buf || sm.decoding) continue;
      sm.decoding = true;
      const p = actx.decodeAudioData(sm.raw.slice(0), (b) => { sm.buf = b; }, () => { sm.decoding = false; });
      if (p && p.catch) p.catch(() => { sm.decoding = false; });
    }
  }
  function playSample(name) {
    const sm = SAMPLES[name];
    if (!actx || !sm || !sm.buf || !settings.sound) return false;
    const src = actx.createBufferSource(), g = actx.createGain();
    src.buffer = sm.buf; g.gain.value = sm.vol; src.connect(g); g.connect(actx.destination); src.start();
    return true;
  }

  // ---------- music (title + level tracks, looped gaplessly with WebAudio) ----------
  const music = { tracks: { title: { url: 'sound/title.mp3' }, level: { url: 'sound/level.mp3' }, boss: { url: 'sound/last-dungeon.mp3' } }, src: null, gain: null, want: null, cur: null };
  for (const [name, tr] of Object.entries(music.tracks)) {
    fetch(tr.url).then(r => r.ok ? r.arrayBuffer() : null).then(b => { tr.raw = b; decodeMusic(); }).catch(() => {});
    tr.name = name;
  }
  function decodeMusic() {
    if (!actx) return;
    for (const tr of Object.values(music.tracks)) {
      if (!tr.raw || tr.buf || tr.decoding) continue;
      tr.decoding = true;
      const done = (buf) => {
        tr.buf = buf;
        // skip the encoder's silent padding so the loop has no gap
        const ch = buf.getChannelData(0), th = 0.0015;
        let a = 0, b = ch.length - 1;
        while (a < ch.length && Math.abs(ch[a]) < th) a++;
        while (b > a && Math.abs(ch[b]) < th) b--;
        tr.loopStart = a / buf.sampleRate; tr.loopEnd = (b + 1) / buf.sampleRate;
        if (music.want === tr.name && !music.src) playMusic(tr.name);
      };
      const p = actx.decodeAudioData(tr.raw.slice(0), done, () => { tr.decoding = false; });
      if (p && p.catch) p.catch(() => { tr.decoding = false; });
    }
  }
  function playMusic(name) {
    music.want = name;
    const tr = music.tracks[name];
    if (!actx || !tr || !tr.buf || !settings.music) return;
    stopMusic(music.src ? 0.3 : 0);
    const g = actx.createGain(); g.connect(actx.destination);
    const t = actx.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.6);
    const s = actx.createBufferSource(); s.buffer = tr.buf; s.loop = true;
    s.loopStart = tr.loopStart; s.loopEnd = tr.loopEnd;
    s.connect(g); s.start(t, tr.loopStart);
    music.src = s; music.gain = g; music.cur = name;
  }
  function stopMusic(fade) {
    if (!music.src) return;
    const s = music.src, g = music.gain; music.src = null; music.cur = null;
    const t = actx.currentTime;
    if (fade) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); }
    try { s.stop(t + (fade || 0)); } catch (e) { /* already stopped */ }
  }
  function endMusic() { music.want = null; stopMusic(1.5); }
  let noiseBuf = null;
  function sfx(type) {
    if (!actx || !settings.sound) return;
    if (playSample(type)) return;
    const t = actx.currentTime;
    const out = actx.createGain(); out.connect(actx.destination);
    const tone = (wave, f0, f1, dur, vol) => {
      const o = actx.createOscillator(); const g = actx.createGain();
      o.type = wave; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
    };
    const noise = (dur, vol, f0, f1) => {
      if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.5, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const s = actx.createBufferSource(); s.buffer = noiseBuf;
      const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(bp); bp.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
    };
    switch (type) {
      case 'whoosh': case 'flykick': case 'superpunch': noise(0.12, 0.18, 900, 3000); break;
      case 'hit': tone('sine', 170, 55, 0.13, 0.5); noise(0.05, 0.25, 2500, 900); break;
      case 'heavy': tone('sine', 120, 38, 0.24, 0.6); noise(0.1, 0.35, 1800, 300); break;
      case 'jump': tone('square', 260, 620, 0.12, 0.05); break;
      case 'land': tone('sine', 90, 50, 0.08, 0.25); break;
      case 'hurt': tone('sawtooth', 240, 90, 0.25, 0.12); noise(0.08, 0.2, 1500, 500); break;
      case 'claw': noise(0.16, 0.2, 4000, 1200); break;
      case 'ko': tone('triangle', 400, 60, 0.6, 0.18); break;
      case 'pickup': tone('triangle', 520, 1040, 0.12, 0.12); setTimeout(() => sfx('pickup2'), 90); break;
      case 'pickup2': tone('triangle', 780, 1560, 0.14, 0.1); break;
      case 'go': tone('square', 440, 440, 0.08, 0.04); break;
      case 'winner': tone('triangle', 520, 1040, 0.3, 0.15); break;
      case 'secret': tone('triangle', 784, 1568, 0.12, 0.12); setTimeout(() => sfx('secret2'), 100); setTimeout(() => sfx('secret3'), 200); break;
      case 'secret2': tone('triangle', 988, 1976, 0.12, 0.12); break;
      case 'secret3': tone('triangle', 1175, 2350, 0.25, 0.12); break;
      case 'boomerang': noise(0.5, 0.18, 1200, 2400); tone('square', 300, 600, 0.3, 0.04); break;
      case 'dash': noise(0.16, 0.22, 2600, 500); break;
      case 'cast': tone('sine', 300, 900, 0.5, 0.06); tone('triangle', 450, 1350, 0.5, 0.04); break;
      case 'zap': noise(0.3, 0.4, 5000, 400); tone('sawtooth', 160, 40, 0.3, 0.18); break;
      case 'ready': tone('triangle', 660, 1320, 0.14, 0.12); setTimeout(() => sfx('ready2'), 110); break;
      case 'ready2': tone('triangle', 990, 1980, 0.18, 0.1); break;
      case 'powerup': tone('sawtooth', 110, 880, 0.7, 0.12); tone('square', 220, 1760, 0.7, 0.04); noise(0.6, 0.22, 400, 4000); break;
      case 'powerdown': tone('triangle', 700, 140, 0.45, 0.14); break;
      case 'throw': noise(0.2, 0.28, 3200, 700); tone('square', 500, 200, 0.12, 0.04); break;
      case 'roar': tone('sawtooth', 95, 55, 0.6, 0.22); noise(0.45, 0.25, 600, 200); break;
      case 'bonk': tone('sine', 140, 30, 0.35, 0.7); noise(0.15, 0.4, 1500, 200); break;
    }
  }

  // ---------- input ----------
  const keys = new Set();
  const input = { dx: 0, dz: 0, padX: 0, padZ: 0, buf: { punch: 0, jump: 0, kick: 0, super: 0, dash: 0, banana: 0 }, dashDir: 'R' };
  const press = (k) => { input.buf[k] = 0.18; };
  // double-tap a direction to dash
  let lastTap = { d: null, t: 0 };
  function tapDir(d) {
    const now = performance.now();
    if (lastTap.d === d && now - lastTap.t < 260) { input.dashDir = d; press('dash'); lastTap = { d: null, t: 0 }; }
    else lastTap = { d, t: now };
  }
  const KEYMAP = { ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R', ArrowUp: 'U', KeyW: 'U', ArrowDown: 'D', KeyS: 'D' };
  addEventListener('keydown', (e) => {
    audioInit();
    if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
    if (e.repeat) return;
    if (KEYMAP[e.code]) tapDir(KEYMAP[e.code]);
    if (e.code === 'KeyJ' || e.code === 'Space') { press('jump'); e.preventDefault(); }
    if (e.code === 'KeyK' || e.code === 'KeyZ') press('punch');
    if (e.code === 'KeyL' || e.code === 'KeyX') press('kick');
    if (e.code === 'KeyO' || e.code === 'KeyC') press('super');
    if (e.code === 'KeyB') press('banana');
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ' || e.code === 'KeyK') startFromScreen();
  });
  addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
  addEventListener('blur', () => { keys.clear(); if (game.mode === 'play') togglePause(true); });

  const pad = document.getElementById('pad'), knob = document.getElementById('knob');
  let padId = null, padNeutral = true;
  function padMove(e) {
    const r = pad.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let vx = e.clientX - cx, vy = e.clientY - cy;
    const len = Math.hypot(vx, vy), lim = R * 0.55;
    if (len > lim) { vx *= lim / len; vy *= lim / len; }
    knob.style.transform = `translate(${vx}px,${vy}px)`;
    const dead = R * 0.16;
    if (len < dead) { input.padX = 0; input.padZ = 0; padNeutral = true; return; }
    const ang = Math.atan2(vy, vx), oct = Math.round(ang / (Math.PI / 4));
    const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const d = dirs[(oct + 8) % 8];
    input.padX = d[0]; input.padZ = d[1];
    if (padNeutral) { padNeutral = false; tapDir(d[0] ? (d[0] > 0 ? 'R' : 'L') : (d[1] > 0 ? 'D' : 'U')); }
  }
  pad.addEventListener('pointerdown', (e) => { audioInit(); padId = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch (_) {} padMove(e); e.preventDefault(); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) padMove(e); });
  const padEnd = (e) => { if (e.pointerId !== padId) return; padId = null; padNeutral = true; input.padX = input.padZ = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', padEnd); pad.addEventListener('pointercancel', padEnd); pad.addEventListener('lostpointercapture', padEnd);

  for (const b of document.querySelectorAll('.b')) {
    const on = (e) => { audioInit(); b.classList.add('on'); press(b.dataset.k); try { b.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); };
    const off = () => b.classList.remove('on');
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  canvas.addEventListener('pointerdown', () => { audioInit(); startFromScreen(); });

  function readInput(dt) {
    let x = input.padX, z = input.padZ;
    if (keys.has('L')) x -= 1; if (keys.has('R')) x += 1; if (keys.has('U')) z -= 1; if (keys.has('D')) z += 1;
    input.dx = clamp(x, -1, 1); input.dz = clamp(z, -1, 1);
    for (const k in input.buf) input.buf[k] = Math.max(0, input.buf[k] - dt);
  }
  const take = (k) => { if (input.buf[k] > 0) { input.buf[k] = 0; return true; } return false; };

  // ---------- UI wiring ----------
  const menu = document.getElementById('menu'), pauseBtn = document.getElementById('pauseBtn');
  const mGrain = document.getElementById('mGrain'), mSound = document.getElementById('mSound'), mMusic = document.getElementById('mMusic');
  const touchUI = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  function syncMenu() { mGrain.textContent = 'Film grain: ' + (settings.grain ? 'on' : 'off'); mSound.textContent = 'Sound effects: ' + (settings.sound ? 'on' : 'off'); mMusic.textContent = 'Music: ' + (settings.music ? 'on' : 'off'); }
  function showControls(on) {
    pad.style.display = on && touchUI ? 'block' : 'none';
    document.getElementById('btns').style.display = on && touchUI ? 'block' : 'none';
    document.getElementById('hint').style.display = on && !touchUI ? 'block' : 'none';
    pauseBtn.style.display = on ? 'block' : 'none';
  }
  function togglePause(force) {
    if (game.mode === 'play') { game.mode = 'paused'; menu.style.display = 'flex'; syncMenu(); document.getElementById('mResume').focus(); if (actx) actx.suspend().catch(() => {}); }
    else if (game.mode === 'paused' && force !== true) { game.mode = 'play'; menu.style.display = 'none'; if (actx) actx.resume().catch(() => {}); }
  }
  pauseBtn.addEventListener('click', () => togglePause());
  document.getElementById('mResume').addEventListener('click', () => togglePause());
  document.getElementById('mRestart').addEventListener('click', () => { menu.style.display = 'none'; if (actx) actx.resume().catch(() => {}); newGame(); });
  mGrain.addEventListener('click', () => { settings.grain = !settings.grain; store.set('grain', settings.grain); syncMenu(); });
  mSound.addEventListener('click', () => { settings.sound = !settings.sound; store.set('sound', settings.sound); syncMenu(); });
  mMusic.addEventListener('click', () => {
    settings.music = !settings.music; store.set('music', settings.music); syncMenu();
    if (settings.music) { if (music.want) playMusic(music.want); } else stopMusic(0.2);
  });

  // ---------- world ----------
  const DEFS = {
    runt: { art: 'wicks_runt', name: 'Wicksextra runt', h: 74, hp: 18, speed: 92, dmg: 5, reach: 30, windup: 0.32, active: 0.16, recover: 0.45, wide: 0.95, score: 100, lunge: 170, armor: 0, drop: 0.25, knock: false },
    std: { art: 'wicks_std', name: 'Wicksextra', h: 106, hp: 34, speed: 62, dmg: 9, reach: 40, windup: 0.45, active: 0.18, recover: 0.55, wide: 1, score: 150, lunge: 70, armor: 0, drop: 0.3, knock: false },
    // colour variants of the standard Wicksextra: red fights up close, yellow throws claws, purple calls down lightning
    yel: { art: 'wicks_yel', name: 'Yellow Wicksextra', h: 106, hp: 28, speed: 60, dmg: 7, reach: 40, windup: 0.45, active: 0.18, recover: 0.55, wide: 1, score: 175, lunge: 60, armor: 0, drop: 0.3, knock: false, ai: 'ranged' },
    pur: { art: 'wicks_pur', name: 'Purple Wicksextra', h: 106, hp: 30, speed: 56, dmg: 12, reach: 40, windup: 0.45, active: 0.18, recover: 0.55, wide: 1, score: 200, lunge: 60, armor: 0, drop: 0.35, knock: false, ai: 'magic' },
    brute: { art: 'wicks_brute', name: 'Wicksextra brute', h: 150, hp: 90, speed: 44, dmg: 16, reach: 56, windup: 0.62, active: 0.22, recover: 0.8, wide: 1.22, score: 400, lunge: 40, armor: 1, drop: 1, knock: true },
    boss: { art: 'wicks_boss', name: 'Wicksextra boss', h: 200, hp: 380, speed: 58, dmg: 14, reach: 66, windup: 0.55, active: 0.22, recover: 0.7, wide: 1.3, score: 3000, lunge: 60, armor: 1, drop: 1, knock: true, boss: true },
  };
  const WAVES = [
    { x: 560, foes: ['std', 'runt', 'runt'] },
    { x: 1260, foes: ['std', 'yel', 'runt', 'runt'] },
    { x: 1960, foes: ['brute', 'pur', 'runt'] },
    { x: 2660, foes: ['std', 'yel', 'runt', 'pur', 'runt'] },
    { x: 3360, foes: ['brute', 'yel', 'runt', 'brute', 'pur'] },
    { x: 4060, foes: ['boss'], boss: true },
  ];

  // Three hidden bananas. Invisible until you're close; now and then one glints.
  // 1: behind the start (walk left).  2: the far back edge of the path between waves 2 and 3.  3: the front edge just before the boss.
  const SECRETS = [
    { x: 34, z: GROUND_TOP + 3 },
    { x: 1640, z: GROUND_TOP + 2 },
    { x: 3760, z: GROUND_BOT - 1 },
  ];
  const BOOMER_RANGE = 280, BOOMER_TIME = 1.3;   // the banana boomerang hits for 10x the superman punch (see updateBoomer)

  // scenery placement (deterministic)
  const scenery = (() => {
    const r = mulberry(34);
    const back = [], mid = [], rocks = [], tufts = [];
    for (let x = -100; x < LEVEL_W * 0.6 + 900; x += rand2(150, 260)) back.push({ x, k: 'tree' + (1 + Math.floor(r() * 3)), h: 150 + r() * 50 });
    for (let x = 120; x < LEVEL_W + 600; x += rand2(380, 720)) mid.push({ x, k: 'tree' + (1 + Math.floor(r() * 3)), h: 250 + r() * 50 });
    for (let x = 0; x < LEVEL_W + 600; x += rand2(90, 230)) rocks.push({ x, z: r() < 0.5 ? GROUND_TOP - 4 + r() * 8 : GROUND_BOT + 6 + r() * 10, k: 'rock' + (1 + Math.floor(r() * 3)), h: 7 + r() * 8 });
    for (let x = 0; x < LEVEL_W + 600; x += rand2(40, 110)) tufts.push({ x, z: GROUND_TOP + r() * (GROUND_BOT - GROUND_TOP + 14) });
    function rand2(a, b) { return a + r() * (b - a); }
    return { back, mid, rocks, tufts };
  })();

  const game = { mode: 'loading', t: 0, camX: 0, shake: 0, hitstop: 0, wave: 0, locked: false, spawnQ: [], spawnT: 0,
    enemies: [], fx: [], pickups: [], shots: [], strikes: [], secrets: [], boomer: null, score: 0, lives: 1, goT: 0, msg: '', msgT: 0, lastHit: null, lastHitT: 0, overT: 0, loadErr: '' };
  let player = null;

  function newPlayer() {
    return { x: 120, z: 300, y: 0, vx: 0, vz: 0, vy: 0, face: 1, hp: 100, state: 'idle', t: 0, walkT: 0,
      combo: 0, comboT: 0, atk: null, inv: 0, flash: 0, air: false, jk: false, energy: 0, superT: 0, bananas: 0, boomerang: false };
  }
  function newGame() {
    player = newPlayer();
    Object.assign(game, { mode: 'play', t: 0, camX: 0, shake: 0, hitstop: 0, wave: 0, locked: false, spawnQ: [], spawnT: 0,
      enemies: [], fx: [], pickups: [], shots: [], strikes: [], secrets: SECRETS.map(o => ({ ...o, got: false })), boomer: null, score: 0, lives: 1, goT: 0, msg: 'Stage 1: the park', msgT: 2.2, lastHit: null, overT: 0 });
    showControls(true);
    playMusic('level');
  }
  function startFromScreen() {
    if (game.mode === 'title') {
      // first tap unlocks sound and starts the title music; the next tap starts the game
      if (!game.armed) { game.armed = true; game.armT = game.t; playMusic('title'); return; }
      if (game.t - game.armT > 0.35) newGame();
      return;
    }
    if ((game.mode === 'over' || game.mode === 'clear') && game.overT > 1.2) newGame();
  }

  function spawn(type, side) {
    const d = DEFS[type];
    const x = side > 0 ? game.camX + VW + 40 + rand(0, 40) : game.camX - 40 - rand(0, 40);
    game.enemies.push({ type, d, x, z: rand(GROUND_TOP + 8, GROUND_BOT - 4), y: 0, vx: 0, vz: 0, vy: 0, face: -side,
      hp: d.hp, state: 'enter', t: 0, role: 'wait', cd: rand(0.4, 1.4), flash: 0, walkT: rand(0, 6), hitBy: -1, hurtN: 0,
      wz: rand(-1, 1), alpha: 1, halfW: d.h * 0.17 * d.wide, side });
  }

  // ---------- combat ----------
  // Energy: every hit landed adds ENERGY_PER_HIT; taking damage empties it. Full = super mode is ready.
  const ENERGY_PER_HIT = 7;          // 15 clean hits to fill
  const SUPER_TIME = 20, SUPER_SPEED = 3, SUPER_DMG = 2;
  const DASH_SPEED = 470, DASH_TIME = 0.4;     // about 190 units
  let atkId = 0;
  const ATTACKS = {
    jab: { dur: 0.2, a0: 0.05, a1: 0.12, reach: 44, dmg: 6, heavy: false, kind: 'punch' },
    jab2: { dur: 0.2, a0: 0.05, a1: 0.12, reach: 46, dmg: 6, heavy: false, kind: 'punch' },
    hook: { dur: 0.36, a0: 0.1, a1: 0.2, reach: 50, dmg: 11, heavy: true, kind: 'punch' },
    kick: { dur: 0.4, a0: 0.12, a1: 0.24, reach: 58, dmg: 12, heavy: true, kind: 'kick' },
    jkick: { dur: 9, a0: 0.04, a1: 9, reach: 52, dmg: 13, heavy: true, kind: 'kick' },
    super: { dur: 9, a0: 0.03, a1: 9, reach: 74, dmg: 15, heavy: true, kind: 'super' },
  };
  function startAttack(name) {
    const a = ATTACKS[name];
    player.atk = { name, a, id: ++atkId, hits: new Set() };
    player.t = 0;
    sfx(name === 'jkick' ? 'flykick' : name === 'super' ? 'superpunch' : 'whoosh');
  }

  function hurtEnemy(e, dmg, heavy, dir) {
    e.hp -= dmg; e.flash = 0.12; game.lastHit = e; game.lastHitT = 2.5;
    game.hitstop = heavy ? 0.085 : 0.05;
    addFx('pow', e.x + dir * e.halfW * 0.3, e.z, e.y + e.d.h * 0.62, heavy);
    sfx(heavy ? 'heavy' : 'hit');
    if (heavy) game.shake = Math.max(game.shake, 5);
    if (e.d.boss) {
      // the boss shrugs off most hits: only every third heavy blow makes it flinch, and never mid-charge
      if (e.hp <= 0) { e.state = 'air'; e.vy = 220; e.vx = dir * 90; e.y = Math.max(e.y, 1); game.score += e.d.score; game.shake = 12; game.hitstop = 0.25; sfx('bonk'); }
      else if (heavy && (e.state === 'move' || e.state === 'recover' || e.state === 'dazed') && ++e.hurtN >= 3) { e.hurtN = 0; e.state = 'hurt'; e.t = 0; e.vx = dir * 70; }
      else if (e.state !== 'charge') e.vx += dir * 12;
      return;
    }
    const armored = e.d.armor && !heavy && e.hp > 0;
    if (e.hp <= 0 || (heavy && !e.d.armor) || (heavy && e.d.armor && e.hurtN >= 2)) {
      e.state = 'air'; e.vy = heavy ? 260 : 180; e.vx = dir * (heavy ? 190 : 120); e.y = Math.max(e.y, 1); e.hurtN = 0;
      if (e.role === 'attack') e.role = 'wait';
      if (e.hp <= 0) { game.score += e.d.score; }
    } else if (!armored || e.hurtN >= 1) {
      e.state = 'hurt'; e.t = 0; e.vx = dir * (heavy ? 120 : 50); e.hurtN++;
    } else { e.hurtN++; e.vx = dir * 15; }
  }

  function hurtPlayer(dmg, dir, knock) {
    const p = player;
    if (p.inv > 0 || p.state === 'down' || p.state === 'getup' || p.state === 'ko') return;
    p.hp -= dmg; p.flash = 0.15; p.atk = null; p.combo = 0; p.sup = false; p.jk = false; p.dj = false;
    if (!(p.superT > 0)) p.energy = 0;
    game.hitstop = 0.06; game.shake = Math.max(game.shake, knock ? 6 : 3);
    sfx('hurt'); addFx('slash', p.x, p.z, p.y + 70, false, -dir);
    if (p.hp <= 0 || knock || p.y > 0) {
      p.state = 'fall'; p.vy = 230; p.vx = dir * 150; p.y = Math.max(1, p.y); p.t = 0;
      if (p.hp <= 0) { p.hp = 0; p.superT = 0; p.energy = 0; sfx('ko'); }
    } else { p.state = 'hurt'; p.t = 0; p.vx = dir * 90; }
  }

  function addFx(kind, x, z, y, big, dir) { game.fx.push({ kind, x, z, y, big, dir: dir || 1, t: 0, life: kind === 'pow' ? 0.28 : kind === 'dust' ? 0.35 : kind === 'score' ? 0.9 : kind === 'burst' ? 0.55 : 0.22, rot: rand(-0.5, 0.5) }); }

  // ---------- update ----------
  function update(dt) {
    game.t += dt;
    if (game.mode !== 'play') { if (game.mode === 'over' || game.mode === 'clear') game.overT += dt; return; }
    readInput(dt);
    if (game.hitstop > 0) { game.hitstop -= dt; return; }
    game.shake = Math.max(0, game.shake - dt * 30);
    game.msgT = Math.max(0, game.msgT - dt);
    game.lastHitT = Math.max(0, game.lastHitT - dt);
    updatePlayer(dt);
    updateWaves(dt);
    for (const e of game.enemies) updateEnemy(e, dt);
    updateShots(dt);
    updateStrikes(dt);
    updateSecrets();
    updateBoomer(dt);
    game.enemies = game.enemies.filter(e => e.alpha > 0);
    separate();
    for (const f of game.fx) f.t += dt;
    game.fx = game.fx.filter(f => f.t < f.life);
    for (const k of game.pickups) {
      k.t += dt;
      if (Math.abs(k.x - player.x) < 18 && Math.abs(k.z - player.z) < 14 && player.y < 20 && player.hp > 0) {
        k.got = true; player.hp = Math.min(100, player.hp + 20); game.score += 50; sfx('pickup'); addFx('score', k.x, k.z, 40);
      }
    }
    game.pickups = game.pickups.filter(k => !k.got && k.t < 14);
    camera(dt);
  }

  // ends the current ground attack, or chains the next punch of the combo
  function continueAttack() {
    const p = player, a = p.atk;
    if (p.t >= a.a.dur) {
      const wasHook = a.name === 'hook';
      p.atk = null; p.comboT = wasHook ? 0 : 0.32; if (wasHook) p.combo = 0;
      if (input.buf.punch > 0 && !wasHook) { take('punch'); p.combo++; startAttack(p.combo === 2 ? 'jab2' : 'hook'); }
    } else if (p.t > a.a.a1 && input.buf.punch > 0 && a.a.kind === 'punch' && a.name !== 'hook' && p.t > a.a.dur * 0.7) {
      take('punch'); p.combo++; startAttack(p.combo === 2 ? 'jab2' : 'hook');
    }
  }

  function updatePlayer(dt) {
    const p = player;
    p.t += dt; p.flash = Math.max(0, p.flash - dt); p.inv = Math.max(0, p.inv - dt); p.comboT = Math.max(0, p.comboT - dt);
    if (p.superT > 0) { p.superT -= dt; if (p.superT <= 0) { p.superT = 0; sfx('powerdown'); game.msg = 'Power fades…'; game.msgT = 1.2; } }
    if (take('super') && p.energy >= 100 && !(p.superT > 0) && ['idle', 'walk', 'jump', 'land'].includes(p.state)) {
      p.energy = 0; p.superT = SUPER_TIME; p.inv = Math.max(p.inv, 0.6);
      game.hitstop = 0.22; game.shake = 9; game.msg = 'SUPER P34NUT!'; game.msgT = 1.6;
      sfx('powerup'); addFx('burst', p.x, p.z, p.y + 55, true);
    }
    if (take('banana') && p.boomerang && !game.boomer && ['idle', 'walk', 'dash', 'jump', 'land'].includes(p.state)) {
      p.boomerang = false;
      game.boomer = { t: 0, face: p.face, x0: p.x, z0: p.z, x: p.x, z: p.z, y: 55, hitsOut: new Set(), hitsBack: new Set() };
      sfx('boomerang'); game.msg = 'BANANA BOOMERANG!'; game.msgT = 1.2;
    }
    const spd = p.superT > 0 ? SUPER_SPEED : 1;
    const busy = p.atk && p.atk.name !== 'jkick' && p.atk.name !== 'super';
    switch (p.state) {
      case 'idle': case 'walk': {
        // you can walk while attacking; facing only turns between attacks
        const sp = 125 * spd, spz = 82 * spd;
        p.vx = input.dx * sp; p.vz = input.dz * spz;
        p.state = (input.dx || input.dz) ? 'walk' : 'idle';
        if (!busy) {
          if (input.dx) p.face = input.dx > 0 ? 1 : -1;
          if (take('dash')) {
            const v = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }[input.dashDir];
            const ds = DASH_SPEED * (p.superT > 0 ? 1.8 : 1);
            p.state = 'dash'; p.dashT = 0; p.vx = v[0] * ds; p.vz = v[1] * ds * 0.6; if (v[0]) p.face = v[0];
            sfx('dash'); addFx('dust', p.x, p.z, 0, true); break;
          }
          if (take('jump')) { p.state = 'jump'; p.dj = false; p.vy = 430; p.y = 0.1; p.t = 0; p.jk = false; sfx('jump'); addFx('dust', p.x, p.z, 0); break; }
          if (take('kick')) { startAttack('kick'); p.combo = 0; break; }
          if (take('punch')) {
            const next = p.comboT > 0 ? p.combo + 1 : 1;
            p.combo = next > 3 ? 1 : next;
            startAttack(p.combo === 1 ? 'jab' : p.combo === 2 ? 'jab2' : 'hook');
          }
        } else continueAttack();
        break;
      }
      case 'jump': {
        if (p.sup) { p.vz = 0; }                                  // superman punch: locked straight-line dive
        else if (p.dj) { if (input.dx) p.vx += input.dx * 200 * dt; }   // dash-jump: carries the dash speed, slight steering only
        else { p.vx = input.dx * 120 * 0.9 * spd || p.vx * 0.98; if (input.dx) p.face = input.dx > 0 ? 1 : -1; p.vz = input.dz * 50 * spd; }
        p.vy -= GRAV * (p.sup ? 0.75 : p.dj ? 0.6 : 1) * dt; p.y += p.vy * dt;
        if (!p.jk && take('kick')) { p.jk = true; startAttack('jkick'); }
        if (!p.jk && take('punch')) { p.jk = true; p.sup = true; startAttack('super'); p.vx = p.face * Math.max(260, Math.abs(p.vx)); p.vy = clamp(p.vy, 60, 160); }
        if (p.y <= 0) {
          p.y = 0; p.vy = 0; p.atk = null; p.jk = false; sfx('land');
          if (p.dj) { p.dj = false; p.vx *= 0.3; p.vz *= 0.3; }
          if (p.sup) { p.sup = false; p.state = 'land'; p.t = 0; addFx('dust', p.x, p.z, 0, true); }
          else { p.state = 'idle'; addFx('dust', p.x, p.z, 0); }
        }
        break;
      }
      case 'land': p.vx *= 0.86; if (p.t > 0.26) p.state = 'idle'; break;
      case 'dash': {
        // a fixed-length dash; punching or kicking during it keeps the dash speed going
        p.dashT += dt;
        if (!p.atk) {
          if (take('kick')) { startAttack('kick'); p.combo = 0; }
          else if (take('punch')) { p.combo = 1; startAttack('jab'); }
        } else continueAttack();
        if (take('jump')) { p.state = 'jump'; p.dj = true; p.vy = 300; p.y = 0.1; p.t = 0; p.jk = false; p.atk = null; sfx('jump'); addFx('dust', p.x, p.z, 0, true); break; }
        if (p.dashT > DASH_TIME) { p.state = p.atk ? 'walk' : 'idle'; }
        else if (Math.random() < dt * 25) addFx('dust', p.x, p.z, 0);
        break;
      }
      case 'hurt': p.vx *= 0.85; if (p.t > 0.32) p.state = 'idle'; break;
      case 'fall': {
        p.vy -= GRAV * dt; p.y += p.vy * dt; p.vx *= 0.99;
        if (p.y <= 0) { p.y = 0; p.state = 'down'; p.t = 0; p.vx = 0; game.shake = 5; sfx('land'); addFx('dust', p.x, p.z, 0, true); }
        break;
      }
      case 'down': {
        p.vx = 0;
        if (p.t > (p.hp <= 0 ? 1.3 : 0.75)) {
          if (p.hp <= 0) {
            game.lives--;
            if (game.lives <= 0) { game.mode = 'over'; game.overT = 0; showControls(false); endMusic(); return; }
            p.hp = 100; p.inv = 2.2; game.msg = 'Get up, P34NUT!'; game.msgT = 1.4;
            for (const e of game.enemies) if (Math.abs(e.x - p.x) < 140 && e.hp > 0 && !e.d.boss) { e.state = 'air'; e.vy = 160; e.vx = Math.sign(e.x - p.x || 1) * 200; e.y = 1; e.role = 'wait'; }
          }
          p.state = 'getup'; p.t = 0;
        }
        break;
      }
      case 'getup': if (p.t > 0.4) { p.state = 'idle'; p.inv = Math.max(p.inv, 1); } break;
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.state !== 'fall') p.z = clamp(p.z, GROUND_TOP, GROUND_BOT);
    const minX = game.camX + 16, maxX = game.locked ? game.camX + VW - 16 : LEVEL_W - 30;
    p.x = clamp(p.x, minX, maxX);
    if (p.state === 'walk') p.walkT += dt * 11; else p.walkT = 0;

    // attack hit checks
    const a = p.atk;
    if (a && p.t >= a.a.a0 && p.t <= a.a.a1) {
      for (const e of game.enemies) {
        if (a.hits.has(e) || e.hp <= 0 || e.state === 'air' || e.state === 'down' || e.state === 'enter' && (e.x < game.camX || e.x > game.camX + VW)) continue;
        const dx = (e.x - p.x) * p.face, dz = Math.abs(e.z - p.z);
        if (dz > (e.d.boss ? 22 : 17) || dx < -6 || dx > a.a.reach + e.halfW) continue;
        if ((a.name === 'jkick' || a.name === 'super') && p.y > e.d.h * 0.95) continue;
        a.hits.add(e);
        hurtEnemy(e, a.a.dmg * (p.superT > 0 ? SUPER_DMG : 1), a.a.heavy, p.face);
        if (!(p.superT > 0) && p.energy < 100) {
          p.energy = Math.min(100, p.energy + ENERGY_PER_HIT);
          if (p.energy >= 100) { game.msg = touchUI ? 'SUPER READY! Tap SUPER' : 'SUPER READY! Press O'; game.msgT = 1.8; sfx('ready'); }
        }
      }
      // punching a thrown claw knocks it out of the air
      for (const sh of game.shots) {
        if (sh.done) continue;
        const dx = (sh.x - p.x) * p.face;
        if (Math.abs(sh.z - p.z) < 17 && dx > -6 && dx < a.a.reach + 10) { sh.done = true; addFx('pow', sh.x, sh.z, sh.y, false); sfx('hit'); }
      }
    }
  }

  function updateEnemy(e, dt) {
    const p = player, d = e.d;
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.cd -= dt;
    if (d.boss && updateBoss(e, dt)) return;
    if (d.ai && updateCaster(e, dt)) return;
    const toP = p.x - e.x;
    switch (e.state) {
      case 'enter': {
        e.face = Math.sign(toP) || e.face;
        e.vx = e.face * d.speed * 1.2; e.vz = 0; e.walkT += dt * 9;
        const m = Math.max(20, e.halfW);
        if (e.x > game.camX + m && e.x < game.camX + VW - m) { e.state = 'move'; e.t = 0; }
        break;
      }
      case 'move': {
        e.face = Math.sign(toP) || e.face;
        const attackers = game.enemies.filter(o => o.role === 'attack' && o.hp > 0).reduce((s, o) => s + (o.d.armor ? 2 : 1), 0);
        if (e.role !== 'attack' && e.cd <= 0 && attackers < 2 && p.hp > 0) e.role = 'attack';
        let tx, tz, sp = d.speed;
        if (e.role === 'attack') {
          const side = e.x < p.x ? -1 : 1;
          tx = p.x + side * (d.reach * 0.75 + e.halfW); tz = p.z;
        } else {
          const side = e.x < p.x ? -1 : 1;
          tx = p.x + side * (130 + (e.halfW * 2)); tz = clamp(p.z + e.wz * 40, GROUND_TOP, GROUND_BOT); sp *= 0.65;
          if (Math.random() < dt * 0.4) e.wz = rand(-1, 1);
        }
        tx = clamp(tx, game.camX + 20, game.camX + VW - 20);
        const ex = tx - e.x, ez = tz - e.z;
        e.vx = Math.abs(ex) > 4 ? Math.sign(ex) * sp : 0;
        e.vz = Math.abs(ez) > 3 ? Math.sign(ez) * sp * 0.7 : 0;
        if (e.vx || e.vz) e.walkT += dt * (6 + sp / 20);
        if (e.role === 'attack' && Math.abs(e.z - p.z) < 9 && Math.abs(toP) < d.reach + e.halfW + 16 && p.state !== 'down' && p.state !== 'getup') {
          e.state = 'windup'; e.t = 0; e.vx = e.vz = 0;
        }
        break;
      }
      case 'windup': e.vx = e.vz = 0; e.face = Math.sign(toP) || e.face; if (e.t >= d.windup) { e.state = 'swipe'; e.t = 0; e.hitDone = false; sfx('claw'); e.vx = e.face * d.lunge; } break;
      case 'swipe': {
        e.vx *= 0.88;
        if (!e.hitDone) {
          const dx = (p.x - e.x) * e.face;
          if (Math.abs(p.z - e.z) < 16 && dx > -8 && dx < d.reach + e.halfW + 14 && p.y < 36) { e.hitDone = true; hurtPlayer(d.dmg, e.face, d.knock); }
        }
        if (e.t >= d.active) { e.state = 'recover'; e.t = 0; }
        break;
      }
      case 'recover': e.vx *= 0.8; if (e.t >= d.recover) { e.state = 'move'; e.role = 'wait'; e.cd = rand(0.6, 1.6); } break;
      case 'hurt': e.vx *= 0.85; if (e.t > 0.3) { e.state = 'move'; e.t = 0; if (e.role === 'attack') { e.role = 'wait'; e.cd = rand(0.3, 0.9); } } break;
      case 'air': {
        e.vy -= GRAV * dt; e.y += e.vy * dt;
        if (e.y <= 0) {
          e.y = 0; e.vy = 0; e.vx *= 0.3; e.state = 'down'; e.t = 0; addFx('dust', e.x, e.z, 0, e.d.armor); sfx('land');
          if (e.hp <= 0) { e.state = 'dead'; e.t = 0; if (Math.random() < d.drop) game.pickups.push({ x: e.x, z: e.z, t: 0 }); }
        }
        break;
      }
      case 'down': e.vx *= 0.8; if (e.t > 0.7) { e.state = 'getup'; e.t = 0; } break;
      case 'getup': if (e.t > 0.4) { e.state = 'move'; e.t = 0; e.cd = rand(0.5, 1.2); } break;
      case 'dead': e.vx *= 0.8; if (e.t > 0.9) e.alpha = Math.max(0, 1 - (e.t - 0.9) / 0.35); break;
    }
    e.x += e.vx * dt; e.z += e.vz * dt;
    e.z = clamp(e.z, GROUND_TOP, GROUND_BOT);
    if (e.state !== 'enter' && e.state !== 'dead') e.x = clamp(e.x, game.camX + 10, game.camX + VW - 10);
  }

  // ---------- the boss ----------
  // Keeps its distance, throws claws from range and charges with a headbutt. Melee swipe when close.
  // Returns true when it handled this frame; otherwise the shared enemy code runs (enter, swipe, hurt, death…).
  function updateBoss(e, dt) {
    const p = player, d = e.d, toP = p.x - e.x, dist = Math.abs(toP);
    const rage = e.hp < d.hp * 0.5;                 // second half of the fight: faster, three claws at once
    const lo = game.camX + e.halfW, hi = game.camX + VW - e.halfW;
    const canAct = p.hp > 0 && p.state !== 'down' && p.state !== 'getup';
    switch (e.state) {
      case 'move': {
        e.face = Math.sign(toP) || e.face;
        const side = e.x < p.x ? -1 : 1;
        const keep = e.cd > 0 ? 190 : d.reach * 0.7 + e.halfW;
        const tx = clamp(p.x + side * keep, lo, hi), ex = tx - e.x, ez = p.z - e.z;
        e.vx = Math.abs(ex) > 6 ? Math.sign(ex) * d.speed : 0;
        e.vz = Math.abs(ez) > 4 ? Math.sign(ez) * d.speed * 0.6 : 0;
        if (e.vx || e.vz) e.walkT += dt * 6;
        if (e.cd <= 0 && canAct) {
          const close = dist < d.reach + e.halfW + 20 && Math.abs(e.z - p.z) < 12;
          const r = Math.random();
          if (close && r < 0.55) { e.state = 'windup'; e.t = 0; e.vx = e.vz = 0; return false; }
          if (!close && r < 0.55) { e.state = 'aim'; e.t = 0; }
          else { e.state = 'crouch'; e.t = 0; }
          e.vx = e.vz = 0;
        }
        break;
      }
      case 'aim': {                                  // raise a claw, then throw
        e.vx = e.vz = 0; e.face = Math.sign(toP) || e.face;
        if (e.t >= (rage ? 0.4 : 0.55)) {
          const n = rage ? 3 : 1;
          for (let i = 0; i < n; i++) {
            const z = clamp(p.z + (i - (n - 1) / 2) * 24, GROUND_TOP, GROUND_BOT);
            game.shots.push({ x: e.x + e.face * e.halfW * 0.7, z, y: 58, vx: e.face * (rage ? 360 : 320), t: 0, rot: 0 });
          }
          sfx('throw'); e.state = 'throw'; e.t = 0;
        }
        break;
      }
      case 'throw': e.vx = 0; if (e.t >= 0.35) { e.state = 'move'; e.t = 0; e.cd = rand(0.9, 1.7); } break;
      case 'crouch': {                               // head down, pawing the ground, then charge
        e.vx = 0; e.face = Math.sign(toP) || e.face;
        e.vz = Math.abs(p.z - e.z) > 3 ? Math.sign(p.z - e.z) * 45 : 0;
        if (e.t >= (rage ? 0.5 : 0.7)) { e.state = 'charge'; e.t = 0; e.cdir = e.face; e.hitDone = false; e.vz = 0; sfx('roar'); }
        break;
      }
      case 'charge': {
        e.vx = e.cdir * (rage ? 500 : 430); e.vz = 0; e.walkT += dt * 20;
        if (Math.random() < dt * 20) addFx('dust', e.x - e.cdir * e.halfW, e.z, 0);
        if (!e.hitDone) {
          const dx = (p.x - e.x) * e.cdir;
          if (Math.abs(p.z - e.z) < 20 && dx > -12 && dx < e.halfW + 22 && p.y < 60) { e.hitDone = true; hurtPlayer(d.dmg + 6, e.cdir, true); }
        }
        const wall = e.cdir > 0 ? e.x >= hi - 1 : e.x <= lo + 1;
        if (wall) { e.state = 'dazed'; e.t = 0; e.dazeT = 1.6; e.vx = -e.cdir * 60; game.shake = 10; sfx('bonk'); addFx('pow', e.x + e.cdir * e.halfW, e.z, d.h * 0.8, true); }
        else if (e.t > 1.6) { e.state = 'dazed'; e.t = 0; e.dazeT = 0.7; }
        break;
      }
      case 'dazed': e.vx *= 0.85; e.vz = 0; if (e.t >= e.dazeT) { e.state = 'move'; e.t = 0; e.cd = rand(0.8, 1.5); } break;
      default: return false;
    }
    e.x = clamp(e.x + e.vx * dt, lo, hi); e.z = clamp(e.z + e.vz * dt, GROUND_TOP, GROUND_BOT);
    return true;
  }

  // Yellow (ranged) and purple (magic) Wicksextra: keep their distance instead of crowding in.
  // Yellow lines up with P34NUT and throws a claw; purple marks the ground under him and calls down lightning.
  function updateCaster(e, dt) {
    const p = player, d = e.d, toP = p.x - e.x;
    const lo = game.camX + 20, hi = game.camX + VW - 20;
    const canAct = p.hp > 0 && p.state !== 'down' && p.state !== 'getup';
    switch (e.state) {
      case 'move': {
        e.face = Math.sign(toP) || e.face;
        const side = e.x < p.x ? -1 : 1;
        let tx = p.x + side * (d.ai === 'ranged' ? 200 : 170);
        if (tx < lo || tx > hi) tx = p.x - side * (d.ai === 'ranged' ? 200 : 170);   // no room: go round to the other side
        tx = clamp(tx, lo, hi);
        const tz = d.ai === 'ranged' ? p.z : clamp(p.z + e.wz * 45, GROUND_TOP, GROUND_BOT);
        if (Math.random() < dt * 0.4) e.wz = rand(-1, 1);
        const ex = tx - e.x, ez = tz - e.z;
        e.vx = Math.abs(ex) > 5 ? Math.sign(ex) * d.speed : 0;
        e.vz = Math.abs(ez) > 3 ? Math.sign(ez) * d.speed * 0.7 : 0;
        if (e.vx || e.vz) e.walkT += dt * 8;
        if (e.cd <= 0 && canAct) {
          if (d.ai === 'ranged' && Math.abs(e.z - p.z) < 14 && Math.abs(toP) > 70) { e.state = 'aim'; e.t = 0; e.vx = e.vz = 0; }
          else if (d.ai === 'magic' && game.strikes.length < 2) { e.state = 'cast'; e.t = 0; e.vx = e.vz = 0; sfx('cast'); }
        }
        break;
      }
      case 'aim': {
        e.vx = e.vz = 0; e.face = Math.sign(toP) || e.face;
        if (e.t >= 0.5) {
          game.shots.push({ x: e.x + e.face * e.halfW, z: e.z, y: 55, vx: e.face * 290, t: 0, rot: 0, dmg: 7, col: '#d4a800', size: 0.8 });
          sfx('throw'); e.state = 'throw'; e.t = 0;
        }
        break;
      }
      case 'throw': if (e.t >= 0.3) { e.state = 'move'; e.t = 0; e.cd = rand(1.6, 2.8); } break;
      case 'cast': {
        e.vx = e.vz = 0; e.face = Math.sign(toP) || e.face;
        if (e.t >= 0.6) {
          game.strikes.push({ x: p.x, z: p.z, t: 0, warn: 0.9, done: false });
          e.state = 'throw'; e.t = 0;
        }
        break;
      }
      default: return false;
    }
    e.x = clamp(e.x + e.vx * dt, game.camX + 10, game.camX + VW - 10); e.z = clamp(e.z + e.vz * dt, GROUND_TOP, GROUND_BOT);
    return true;
  }

  // purple lightning: a marked circle on the ground, then a bolt that hurts anyone in P34NUT's place
  const STRIKE_RX = 40, STRIKE_RZ = 18;
  function updateStrikes(dt) {
    const p = player;
    for (const s of game.strikes) {
      s.t += dt;
      if (!s.done && s.t >= s.warn) {
        s.done = true; sfx('zap'); game.shake = Math.max(game.shake, 4);
        const dx = (p.x - s.x) / STRIKE_RX, dz = (p.z - s.z) / STRIKE_RZ;
        if (dx * dx + dz * dz < 1 && p.y < 50) hurtPlayer(DEFS.pur.dmg, Math.sign(p.x - s.x) || 1, false);
      }
    }
    game.strikes = game.strikes.filter(s => s.t < s.warn + 0.35);
  }

  function updateSecrets() {
    const p = player;
    for (const s of game.secrets) {
      if (s.got || Math.abs(s.x - p.x) > 18 || Math.abs(s.z - p.z) > 14 || p.y > 24) continue;
      s.got = true; p.bananas++; game.score += 500; sfx('secret');
      addFx('burst', s.x, s.z, 12, false);
      if (p.bananas >= SECRETS.length) { p.boomerang = true; game.msg = touchUI ? 'BANANA BOOMERANG UNLOCKED!' : 'BANANA BOOMERANG UNLOCKED! Press B'; game.msgT = 2.6; }
      else { game.msg = `Secret banana ${p.bananas}/${SECRETS.length}!`; game.msgT = 1.6; }
    }
  }
  // flies out in front of P34NUT and curves back to him, hitting each enemy once on the way out and once on the way back
  function updateBoomer(dt) {
    const b = game.boomer, p = player;
    if (!b) return;
    b.t += dt;
    const u = Math.min(1, b.t / BOOMER_TIME), out = u < 0.5;
    const reach = Math.sin(u * Math.PI) * BOOMER_RANGE;
    const homeX = lerp(b.x0, p.x, u), homeZ = lerp(b.z0, p.z, u);
    b.x = homeX + b.face * reach; b.z = homeZ - Math.sin(u * Math.PI * 2) * 22;
    const hits = out ? b.hitsOut : b.hitsBack;
    for (const e of game.enemies) {
      if (hits.has(e) || e.hp <= 0 || ['air', 'down', 'dead', 'enter'].includes(e.state)) continue;
      if (Math.abs(e.z - b.z) < 22 && Math.abs(e.x - b.x) < e.halfW + 14) { hits.add(e); hurtEnemy(e, ATTACKS.super.dmg * 10, true, Math.sign(e.x - p.x) || b.face); }
    }
    if (b.t >= BOOMER_TIME) game.boomer = null;
  }

  function updateShots(dt) {
    const p = player;
    for (const s of game.shots) {
      s.t += dt; s.x += s.vx * dt; s.rot += dt * 16 * Math.sign(s.vx);
      if (!s.done && Math.abs(s.z - p.z) < 13 && Math.abs(s.x - p.x) < 16 && p.y < 34) { s.done = true; hurtPlayer(s.dmg || 10, Math.sign(s.vx), false); }
    }
    game.shots = game.shots.filter(s => !s.done && s.x > game.camX - 60 && s.x < game.camX + VW + 60);
  }

  function separate() {
    const L = game.enemies;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (a.hp <= 0 || b.hp <= 0 || a.state === 'air' || b.state === 'air') continue;
      const dx = b.x - a.x, dz = (b.z - a.z) * 1.6, dist = Math.hypot(dx, dz), min = a.halfW + b.halfW;
      if (dist < min && dist > 0.01) { const push = (min - dist) / 2, nx = dx / dist, nz = dz / dist / 1.6; a.x -= nx * push; b.x += nx * push; a.z -= nz * push; b.z += nz * push; }
    }
  }

  function updateWaves(dt) {
    const p = player;
    if (!game.locked && game.wave < WAVES.length && p.x >= WAVES[game.wave].x) {
      game.locked = true; game.goT = 0;
      const w = WAVES[game.wave];
      game.spawnQ = w.foes.map((t, i) => ({ t, side: i % 2 === 0 ? 1 : -1 }));
      if (w.boss) { game.msg = 'BOSS: THE BIG WICKSEXTRA!'; game.msgT = 2.4; playMusic('boss'); }
      game.spawnT = 0.2;
    }
    if (game.locked) {
      game.spawnT -= dt;
      const alive = game.enemies.filter(e => e.hp > 0).length;
      let spawned = false;
      if (game.spawnQ.length && game.spawnT <= 0 && alive < 4) { const s = game.spawnQ.shift(); spawn(s.t, s.side); game.spawnT = 0.85; spawned = true; }
      if (!game.spawnQ.length && alive === 0 && !spawned) {
        game.locked = false; game.wave++;
        if (game.wave >= WAVES.length) { game.msg = ''; game.endT = 0; }
        else { game.goT = 3.5; sfx('go'); }
      }
    } else game.goT = Math.max(0, game.goT - dt);
    if (game.wave >= WAVES.length && !game.locked) {
      game.endT = (game.endT || 0) + dt;
      if (game.endT > 1.6) { game.mode = 'clear'; game.overT = 0; showControls(false); game.score += game.lives * 500; endMusic(); setTimeout(() => sfx('winner'), 2000); }
    }
  }

  function camera(dt) {
    if (game.locked) return;
    const target = clamp(player.x - VW * 0.4, 0, LEVEL_W - VW);
    if (target > game.camX) game.camX = lerp(game.camX, target, Math.min(1, dt * 8));
  }

  // ---------- drawing ----------
  function drawSprite(s, x, y, face, opts) {
    const o = opts || {};
    ctx.save();
    const py = o.py || 0;                       // rotate around a point py units above the feet
    ctx.translate(x, y - py);
    if (o.rot) ctx.rotate(o.rot * face);        // positive rot = lean toward the facing direction
    ctx.translate(0, py);
    ctx.scale(face * (o.sx || 1), o.sy || 1);
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    if (o.before) o.before();
    if (o.clip) { ctx.save(); o.clip(); ctx.clip(); }
    ctx.drawImage(o.flash ? s.flash : s.c, -s.ax * s.w, -s.ay * s.h, s.w, s.h);
    if (o.overlay) { ctx.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * o.overlay.a; ctx.drawImage(s[o.overlay.k], -s.ax * s.w, -s.ay * s.h, s.w, s.h); ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha; }
    if (o.clip) ctx.restore();
    if (o.after) o.after();
    ctx.restore();
  }

  function shadow(x, z, w, y) {
    const k = Math.max(0.35, 1 - y / 220);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.ellipse(x, z, w * k, w * 0.28 * k, 0, 0, Math.PI * 2); ctx.fill();
  }

  function hills(par, base, amp, col, seed) {
    const cx = game.camX * par;
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, VH);
    for (let sx = 0; sx <= VW + 20; sx += 20) {
      const wx = sx + cx;
      const y = base - amp * (0.55 * Math.sin(wx * 0.006 + seed) + 0.3 * Math.sin(wx * 0.013 + seed * 2) + 0.15 * Math.sin(wx * 0.031 + seed * 3));
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(VW, VH); ctx.closePath(); ctx.fill();
  }

  function drawWorld() {
    const cam = game.camX;
    // sky
    ctx.fillStyle = '#878787'; ctx.fillRect(0, 0, VW, VH);
    ctx.fillStyle = '#929292'; ctx.fillRect(0, 120, VW, 80);
    hills(0.12, 168, 16, '#6c6c6c', 1.3);
    // back trees
    for (const t of scenery.back) {
      const sx = t.x - cam * 0.35; if (sx < -200 || sx > VW + 200) continue;
      drawSprite(sprite(t.k, t.h), sx, 214, 1);
    }
    hills(0.45, 212, 12, '#4d4d4d', 4.1);
    // ground
    ctx.fillStyle = '#585858'; ctx.fillRect(0, 226, VW, VH - 226);
    // path (#767676) winding through the walk band
    ctx.fillStyle = '#767676'; ctx.beginPath();
    for (let sx = 0; sx <= VW + 20; sx += 20) { const wx = sx + cam; ctx.lineTo(sx, 272 + 11 * Math.sin(wx * 0.0045) + 5 * Math.sin(wx * 0.011 + 1)); }
    for (let sx = VW + 20; sx >= -20; sx -= 20) { const wx = sx + cam; ctx.lineTo(sx, 334 + 9 * Math.sin(wx * 0.0037 + 2) + 4 * Math.sin(wx * 0.013)); }
    ctx.closePath(); ctx.fill();
    // grass tufts
    ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.beginPath();
    for (const g of scenery.tufts) { const sx = g.x - cam; if (sx < -10 || sx > VW + 10) continue; ctx.moveTo(sx - 4, g.z); ctx.lineTo(sx - 6, g.z - 5); ctx.moveTo(sx, g.z); ctx.lineTo(sx, g.z - 7); ctx.moveTo(sx + 4, g.z); ctx.lineTo(sx + 6, g.z - 5); }
    ctx.stroke();
    // mid trees standing just behind the walk band
    for (const t of scenery.mid) {
      const sx = t.x - cam; if (sx < -260 || sx > VW + 260) continue;
      drawSprite(sprite(t.k, t.h), sx, GROUND_TOP - 6, 1);
    }
    for (const r of scenery.rocks) { const sx = r.x - cam; if (sx < -60 || sx > VW + 60) continue; drawSprite(sprite(r.k, r.h), sx, r.z, 1); }
  }

  // --- P34NUT ---
  const PH = 112; // character height in units
  function drawPlayer(p) {
    const s = sprite('p34nut', PH);
    let rot = 0, sx = 1, sy = 1, oy = 0, ox = 0, py = 0;
    const a = p.atk;
    const ap = a ? clamp(p.t / Math.min(a.a.dur, 0.45), 0, 1) : 0;
    switch (p.state) {
      case 'idle': sy = 1 + 0.012 * Math.sin(game.t * 3); sx = 2 - sy; break;
      case 'walk': oy = -Math.abs(Math.sin(p.walkT)) * 3.5; rot = 0.05 * Math.sin(p.walkT); break;
      case 'jump': {
        const v = clamp(p.vy / 430, -1, 1);
        if (p.sup) { py = 58; rot = Math.min(1.35, p.t * 9); }           // dive forward, fist first
        else if (p.jk) { py = 50; rot = -0.22; }
        else if (p.dj) { py = 50; rot = 0.3; sx = 1.06; }
        else { sy = 1 + v * 0.08; sx = 1 - v * 0.05; }
        break;
      }
      case 'dash': rot = Math.abs(p.vx) > 1 ? 0.2 : 0; sx = Math.abs(p.vx) > 1 ? 1.08 : 1; break;
      case 'land': py = 40; rot = 0.45 * (1 - p.t / 0.26); sy = 1 - 0.06 * (1 - p.t / 0.26); break;
      case 'hurt': rot = -0.18; ox = Math.sin(game.t * 80) * 1.5; break;
      case 'fall': rot = -0.5 - p.t * 2; break;
      case 'down': rot = -Math.PI / 2; break;
      case 'getup': rot = -Math.PI / 2 * (1 - p.t / 0.4); break;
    }
    if (a && (p.state === 'idle' || p.state === 'walk' || p.state === 'dash')) rot = (a.a.kind === 'kick' ? -0.12 : 0.09) * Math.sin(ap * Math.PI);
    const sup = p.superT > 0;
    const blink = p.inv > 0 && !sup && Math.floor(game.t * 14) % 2 === 0;
    if (sup) groundGlow(p.x, p.z, p.y);
    shadow(p.x, p.z, p.sup ? 30 : 22, p.y);
    if (blink) return;
    // super mode: gold aura, white flashes; flickers faster in the last 3 seconds as a warning
    const fading = sup && p.superT < 3;
    const auraOn = sup && (!fading || Math.floor(game.t * 10) % 2 === 0);
    const whiteFlash = sup && Math.floor(game.t * 18) % 3 === 0;
    const kicking = a && a.a.kind === 'kick';
    const ext = !a ? 0 : (a.name === 'jkick' || a.name === 'super') ? Math.min(1, p.t / 0.08)
      : Math.sin(clamp((p.t - a.a.a0 * 0.4) / (a.a.dur * 0.75), 0, 1) * Math.PI);
    drawSprite(s, p.x + ox, p.z - p.y + oy, p.face, { rot, sx, sy, py, flash: p.flash > 0 || whiteFlash,
      overlay: auraOn && !whiteFlash ? { k: 'gold', a: 0.3 + 0.2 * Math.sin(game.t * 30) } : null,
      before: auraOn ? () => drawAura(game.t) : null,
      clip: kicking ? hideFrontLeg : null,
      after: () => {
        if (auraOn && Math.random() < 0.35) sparks();
        if (p.state === 'dash') { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) { const y = -PH * (0.2 + i * 0.2); ctx.beginPath(); ctx.moveTo(-18, y); ctx.lineTo(-40 - (i % 2) * 14, y); ctx.stroke(); } }
        if (!a) return;
        if (kicking) drawLeg(a.name === 'jkick' ? 0.3 + 0.1 * Math.sin(game.t * 20) : lerp(Math.PI / 2, -0.12, ext), p.flash > 0);
        else if (p.flash > 0) return;
        else if (a.a.kind === 'super') drawSuperArm(ext);
        else drawPunch(ext, a.name === 'hook');
      } });
  }
  // Limbs are drawn in the sprite's local space: origin at the feet, +x = facing direction, units match the art.
  // In p34nut.svg the legs split at y≈575; the front leg is x≥333 (art units). Local = (art - anchor) * 125.55/910.25.
  const LEG = { hipX: 2.2, hipY: -39.4, len: 31, w: 6, cutX: -1.6, cutY: -39.6 };
  function hideFrontLeg() {
    ctx.beginPath();
    ctx.rect(-200, -300, 400, 300 + LEG.cutY);          // everything above the crotch
    ctx.rect(-200, LEG.cutY, 200 + LEG.cutX, 100);       // the back leg and its shoe
  }
  // ang: 0 = straight forward, PI/2 = straight down
  function drawLeg(ang, flash) {
    const fx = LEG.hipX + Math.cos(ang) * LEG.len, fy = LEG.hipY + Math.sin(ang) * LEG.len;
    ctx.lineCap = 'round'; ctx.strokeStyle = flash ? '#fff' : '#000'; ctx.lineWidth = LEG.w;
    ctx.beginPath(); ctx.moveTo(LEG.hipX, LEG.hipY); ctx.lineTo(fx, fy); ctx.stroke();
    // shoe: sole faces along the leg, toe turned up as the leg swings forward
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(ang - Math.PI / 2);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(3.2, 2.2, 6.2, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.5, 0.2); ctx.quadraticCurveTo(3, 1.6, 6, 0.6); ctx.stroke();
    ctx.restore();
    if (!flash && ang < 0.5) speedLines(fx + 8, fy, 3);
  }
  function drawPunch(ext, hook) {
    const sx = 4, sy = -80;                       // shoulder
    const fx = sx + 10 + ext * (hook ? 42 : 36), fy = sy + (hook ? -6 * ext : 3);
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 7.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + fx) / 2, sy + (hook ? 8 : 4), fx, fy); ctx.stroke();
    glove(fx + 3, fy, hook ? 8 : 7);
    if (ext > 0.7) speedLines(fx + 10, fy, hook ? 3 : 2);
  }
  // superman punch: arm thrust out past the head (the body is rotated, so "up" points forward)
  function drawSuperArm(ext) {
    const sx = 6, sy = -84, fx = 9, fy = -84 - 26 - 22 * ext;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 7.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.save(); ctx.translate(fx, fy - 4); ctx.rotate(-Math.PI / 2); glove(0, 0, 9); ctx.restore();
    // wind streaks trailing along the body
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) { const x = -10 + i * 6, y0 = 6 + Math.abs(Math.sin(game.t * 30 + i)) * 4; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + 14 + i * 3); ctx.stroke(); }
  }
  function glove(x, y, r) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * 0.3, y - r * 0.55); ctx.lineTo(x - r * 0.3, y + r * 0.2); ctx.moveTo(x + r * 0.15, y - r * 0.6); ctx.lineTo(x + r * 0.15, y + r * 0.1); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - r - 3, y - r * 0.6, 4, r * 1.2); ctx.strokeRect(x - r - 3, y - r * 0.6, 4, r * 1.2);
  }
  function speedLines(x, y, n) {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < n; i++) { const oy = (i - (n - 1) / 2) * 6; ctx.beginPath(); ctx.moveTo(x, y + oy); ctx.lineTo(x + 9, y + oy * 1.3); ctx.stroke(); }
  }

  // Super-mode aura, drawn in the sprite's local space (origin at the feet, up is negative y)
  function drawAura(t) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 2; layer++) {
      const w = layer ? 24 : 36, h = PH * (layer ? 1.02 : 1.2);
      ctx.fillStyle = layer ? 'rgba(255,250,210,0.5)' : 'rgba(255,185,30,0.42)';
      ctx.beginPath(); ctx.moveTo(-w * 0.7, 6);
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const u = i / n, x = lerp(-w, w, u), top = -h * (0.5 + 0.5 * Math.sin(u * Math.PI));
        const flick = 0.5 + 0.5 * Math.sin(t * 26 + i * 2.3 + layer * 1.7);
        ctx.lineTo(x, i % 2 === 0 ? top - 10 - flick * 18 : top + 8);
      }
      ctx.lineTo(w * 0.7, 6); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function sparks() {
    ctx.save(); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    let x = rand(-30, 30), y = rand(-PH * 1.1, -20);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let i = 0; i < 4; i++) { x += rand(-8, 8); y += rand(5, 11); ctx.lineTo(x, y); }
    ctx.stroke(); ctx.restore();
  }
  function groundGlow(x, z, y) {
    const k = Math.max(0.4, 1 - y / 200);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,190,40,${0.22 + 0.08 * Math.sin(game.t * 20)})`;
    ctx.beginPath(); ctx.ellipse(x, z, 46 * k, 12 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }

  // --- Wicksextra ---
  function drawEnemy(e) {
    const d = e.d, s = sprite(d.art, d.h);
    let rot = 0, sx = d.wide, sy = 1, oy = 0, ox = 0;
    switch (e.state) {
      case 'enter': case 'move': oy = -Math.abs(Math.sin(e.walkT)) * 3; rot = 0.06 * Math.sin(e.walkT); break;
      case 'windup': { const k = clamp(e.t / d.windup, 0, 1); rot = -0.14 * k; sy = 1 - 0.07 * k; sx = d.wide * (1 + 0.05 * k); ox = Math.sin(game.t * 70) * 1.2 * k; break; }
      case 'swipe': rot = 0.2; sx = d.wide * 1.04; break;
      case 'recover': rot = 0.2 * (1 - e.t / d.recover); break;
      case 'hurt': rot = -0.2; ox = Math.sin(game.t * 90) * 1.5; break;
      case 'air': rot = -0.6 - e.t * 3; break;
      case 'down': case 'dead': rot = -Math.PI / 2; break;
      case 'getup': rot = -Math.PI / 2 * (1 - e.t / 0.4); break;
      case 'cast': rot = -0.1; sy = 1 + 0.04 * Math.sin(game.t * 30); break;
      case 'aim': { const k = clamp(e.t / 0.5, 0, 1); rot = -0.22 * k; ox = Math.sin(game.t * 60) * 1.2 * k; break; }
      case 'throw': rot = 0.25 * (1 - e.t / 0.35); break;
      case 'crouch': { const k = clamp(e.t / 0.6, 0, 1); rot = 0.38 * k; sy = 1 - 0.08 * k; ox = Math.sin(game.t * 70) * 1.5 * k; break; }
      case 'charge': rot = 0.5; oy = -Math.abs(Math.sin(e.walkT)) * 4; break;
      case 'dazed': rot = 0.12 * Math.sin(game.t * 9); break;
    }
    if (e.state === 'idle') sy = 1 + 0.015 * Math.sin(game.t * 4 + e.walkT);
    shadow(e.x, e.z, e.halfW * 1.25, e.y);
    const blink = e.state === 'dead' && Math.floor(e.t * 12) % 2 === 0 && e.t > 0.3;
    if (blink) return;
    drawSprite(s, e.x + ox, e.z - e.y + oy, e.face, { rot, sx, sy, flash: e.flash > 0, alpha: e.alpha, after: () => {
      if (e.state === 'swipe') clawSlash(d, clamp(e.t / d.active, 0, 1));
      if (e.state === 'aim') { ctx.save(); ctx.translate(-e.halfW * 0.2 / d.wide, -d.h * 0.95); ctx.rotate(game.t * 8); claw(d.boss ? 1.1 : 0.8, d.boss ? null : '#d4a800'); ctx.restore(); }
      if (e.state === 'cast') magicOrb(d.h, e.t);
      if (e.state === 'charge') { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) { const y = -d.h * (0.25 + i * 0.17); ctx.beginPath(); ctx.moveTo(-e.halfW / d.wide - 6, y); ctx.lineTo(-e.halfW / d.wide - 30 - (i % 2) * 12, y); ctx.stroke(); } }
      if (e.state === 'dazed') dizzy(d.h);
      if ((e.state === 'windup' && e.t / d.windup > 0.45) || (e.state === 'aim' && e.t > 0.2) || (e.state === 'crouch' && e.t > 0.25) || (e.state === 'cast' && e.t > 0.2)) { ctx.fillStyle = '#fff'; ctx.font = `${Math.round(d.h * 0.22)}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('!', 0, -d.h * 1.06); }
    } });
  }
  function clawSlash(d, k) {
    const cx = d.reach * 0.35, cy = -d.h * 0.42, r = d.reach * 0.95;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = -1.2 + k * 0.4, a1 = a0 + 1.3 * Math.min(1, k * 2);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(cx, cy + i * 7 - 7, r - i * 4, a0, a1); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy + i * 7 - 7, r - i * 4, a0, a1); ctx.stroke();
    }
  }

  // one thrown claw: three red talons around a hub
  function claw(k, col) {
    ctx.scale(k, k); ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(i * Math.PI * 2 / 3);
      ctx.fillStyle = col || '#ba0000'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-3, -2); ctx.quadraticCurveTo(-2, -13, 9, -17); ctx.quadraticCurveTo(3, -10, 3, -1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  function drawShot(s) {
    shadow(s.x, s.z, 9, s.y);
    ctx.save(); ctx.translate(s.x, s.z - s.y);
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-Math.sign(s.vx) * 14, i * 6); ctx.lineTo(-Math.sign(s.vx) * 32, i * 7); ctx.stroke(); }
    ctx.rotate(s.rot); claw(s.size || 1, s.col); ctx.restore();
  }
  function magicOrb(h, t) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 6 + t * 10 + Math.sin(game.t * 40) * 1.5;
    ctx.fillStyle = 'rgba(170,80,255,0.55)'; ctx.beginPath(); ctx.arc(0, -h * 1.12, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(240,215,255,0.9)'; ctx.beginPath(); ctx.arc(0, -h * 1.12, r * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // ground marker (drawn under everyone) and the bolt itself (drawn over everyone)
  function drawStrikeMark(s) {
    const k = clamp(s.t / s.warn, 0, 1);
    ctx.save(); ctx.translate(s.x, s.z);
    ctx.fillStyle = `rgba(123,47,191,${0.15 + 0.25 * k})`;
    ctx.beginPath(); ctx.ellipse(0, 0, STRIKE_RX * k, STRIKE_RZ * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = Math.floor(game.t * 12) % 2 ? '#c58bff' : '#7b2fbf'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, STRIKE_RX, STRIKE_RZ, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  function drawBolt(s) {
    if (s.t < s.warn) return;
    const k = (s.t - s.warn) / 0.35;
    ctx.save(); ctx.globalAlpha = 1 - k; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const pts = []; let x = s.x + rand(-10, 10);
    for (let y = -10; y < s.z; y += 22) { pts.push([x, y]); x += rand(-14, 14); }
    pts.push([s.x, s.z]);
    for (const [w, col] of [[11, 'rgba(123,47,191,0.6)'], [5, '#c58bff'], [2, '#fff']]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(197,139,255,0.5)';
    ctx.beginPath(); ctx.ellipse(s.x, s.z, STRIKE_RX * (1 + k * 0.5), STRIKE_RZ * (1 + k * 0.5), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function banana(k, alpha) {
    ctx.save(); ctx.scale(k, k); if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.fillStyle = '#f2d43a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-11, -4); ctx.quadraticCurveTo(0, 10, 11, -4); ctx.quadraticCurveTo(0, 4, -11, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a3a12'; ctx.beginPath(); ctx.arc(-11, -4, 1.6, 0, Math.PI * 2); ctx.arc(11, -4, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawSecret(s) {
    if (s.got) return;
    const p = player, near = clamp(1 - (Math.hypot(s.x - p.x, (s.z - p.z) * 2) - 40) / 50, 0, 1);
    const glintT = (game.t + s.x * 0.013) % 4;
    if (near > 0) { ctx.save(); ctx.translate(s.x, s.z - 6 + Math.sin(game.t * 4) * 1.5); ctx.rotate(-0.3); banana(0.8, near); ctx.restore(); }
    if (glintT < 0.3) {
      const k = Math.sin(glintT / 0.3 * Math.PI);
      ctx.save(); ctx.translate(s.x, s.z - 8); ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-6 * k, 0); ctx.lineTo(6 * k, 0); ctx.moveTo(0, -6 * k); ctx.lineTo(0, 6 * k); ctx.stroke(); ctx.restore();
    }
  }
  function drawBoomer(b) {
    shadow(b.x, b.z, 10, b.y);
    ctx.save(); ctx.translate(b.x, b.z - b.y); ctx.rotate(b.t * 22 * b.face);
    banana(1.4); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,240,160,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.z - b.y, 20, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  function dizzy(h) {
    ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const a = game.t * 5 + i * Math.PI * 2 / 3, x = Math.cos(a) * 26, y = -h * 1.04 + Math.sin(a) * 6;
      ctx.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 2.6 : 6.5, b = j / 10 * Math.PI * 2 - Math.PI / 2; ctx.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPickup(k) {
    const bob = Math.sin(k.t * 5) * 2, x = k.x, y = k.z - 10 + bob;
    if (k.t > 11 && Math.floor(k.t * 10) % 2) return;
    shadow(x, k.z, 9, 6);
    ctx.save(); ctx.translate(x, y); ctx.rotate(0.5);
    ctx.fillStyle = '#d9d9d9'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, -5, 5.5, 6.5, 0, 0, Math.PI * 2); ctx.ellipse(0, 5, 6, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d9d9d9'; ctx.fillRect(-4.3, -3, 8.6, 5);
    ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 0.8; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-3, i * 4); ctx.lineTo(3, i * 4 + 1); ctx.stroke(); }
    ctx.restore();
  }

  function drawFx(f) {
    const k = f.t / f.life, y = f.z - f.y;
    ctx.save(); ctx.translate(f.x, y);
    if (f.kind === 'pow') {
      const r = (f.big ? 20 : 13) * (0.6 + k * 0.6);
      ctx.rotate(f.rot); ctx.globalAlpha = 1 - k * 0.6;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      if (f.big) { ctx.fillStyle = '#000'; ctx.font = `${Math.round(r * 0.55)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('POW', 0, 1); }
    } else if (f.kind === 'slash') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ba0000'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-12 * f.dir, -10 + i * 7); ctx.lineTo(12 * f.dir, -18 + i * 7 + k * 6); ctx.stroke(); }
    } else if (f.kind === 'dust') {
      ctx.globalAlpha = 0.6 * (1 - k); ctx.fillStyle = '#bdbdbd';
      for (let i = -1; i <= 1; i += 2) { ctx.beginPath(); ctx.arc(i * (8 + k * (f.big ? 30 : 18)), -3 - k * 4, (f.big ? 7 : 5) * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill(); }
    } else if (f.kind === 'burst') {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = '#ffd23a'; ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(0, 0, 20 + k * 110, 14 + k * 70, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (20 + k * 60), Math.sin(a) * (20 + k * 60)); ctx.lineTo(Math.cos(a) * (36 + k * 95), Math.sin(a) * (36 + k * 95)); ctx.stroke(); }
    } else if (f.kind === 'score') {
      ctx.globalAlpha = 1 - k; ctx.fillStyle = '#fff'; ctx.font = `14px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('+20 HP', 0, -k * 20);
    }
    ctx.restore();
  }

  function drawHUD() {
    const p = player;
    ctx.textBaseline = 'alphabetic';
    // P34NUT health
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.font = `16px ${FONT}`; ctx.textAlign = 'left';
    ctx.strokeText('P34NUT', 14, 26); ctx.fillText('P34NUT', 14, 26);
    bar(14, 32, 130, 10, p.hp / 100, '#f2f2f2');
    for (let i = 0; i < game.lives; i++) miniPeanut(96 + i * 16, 19);
    // energy bar: fills with clean hits; during super mode it shows the time left
    ctx.font = `11px ${FONT}`; ctx.lineWidth = 3;
    if (p.superT > 0) {
      const f = p.superT / SUPER_TIME, flick = Math.floor(game.t * 16) % 2;
      bar(14, 49, 130, 6, f, flick ? '#ffd23a' : '#fff6c0');
      const t = 'SUPER ' + Math.ceil(p.superT) + 's';
      ctx.fillStyle = '#ffd23a'; ctx.strokeText(t, 152, 56); ctx.fillText(t, 152, 56);
    } else if (p.energy >= 100) {
      const flick = Math.floor(game.t * 8) % 2;
      bar(14, 49, 130, 6, 1, flick ? '#ffd23a' : '#ffffff');
      const t = touchUI ? 'SUPER!' : 'SUPER! [O]';
      ctx.fillStyle = flick ? '#ffd23a' : '#fff'; ctx.strokeText(t, 152, 56); ctx.fillText(t, 152, 56);
    } else bar(14, 49, 130, 6, p.energy / 100, '#a8a8a8');
    // score
    ctx.textAlign = 'right'; const sc = String(game.score).padStart(6, '0');
    ctx.strokeText(sc, VW - 14, 26); ctx.fillText(sc, VW - 14, 26);
    if (p.bananas > 0 || p.boomerang) {
      for (let i = 0; i < SECRETS.length; i++) { ctx.save(); ctx.translate(VW - 22 - (SECRETS.length - 1 - i) * 22, 42); banana(0.75, i < p.bananas ? 1 : 0.25); ctx.restore(); }
      if (p.boomerang) {
        const t = touchUI ? 'BANANA!' : 'BANANA! [B]';
        ctx.font = `11px ${FONT}`; ctx.fillStyle = Math.floor(game.t * 6) % 2 ? '#f2d43a' : '#fff'; ctx.lineWidth = 3;
        ctx.strokeText(t, VW - 14, 64); ctx.fillText(t, VW - 14, 64);
      }
      ctx.fillStyle = '#fff';
    }
    // last enemy hit
    const e = game.lastHit;
    if (e && !e.d.boss && game.lastHitT > 0 && game.enemies.includes(e)) {
      ctx.textAlign = 'left'; ctx.font = `12px ${FONT}`; ctx.fillStyle = '#fff';
      ctx.strokeText(e.d.name.toUpperCase(), 14, 74); ctx.fillText(e.d.name.toUpperCase(), 14, 74);
      bar(14, 78, 100, 6, Math.max(0, e.hp) / e.d.hp, '#ba0000');
    }
    // boss health across the bottom of the screen
    const boss = game.enemies.find(o => o.d.boss && o.state !== 'enter');
    if (boss) {
      const w = Math.min(320, VW * 0.5), x = (VW - w) / 2, y = VH - 40;
      ctx.textAlign = 'center'; ctx.font = `14px ${FONT}`; ctx.fillStyle = '#fff'; ctx.lineWidth = 3;
      ctx.strokeText('THE BIG WICKSEXTRA', VW / 2, y - 6); ctx.fillText('THE BIG WICKSEXTRA', VW / 2, y - 6);
      bar(x, y, w, 9, Math.max(0, boss.hp) / boss.d.hp, '#ba0000');
    }
    // GO arrow
    if (game.goT > 0 && Math.floor(game.t * 3) % 2 === 0) {
      ctx.textAlign = 'right'; ctx.font = `30px ${FONT}`; ctx.fillStyle = '#fff'; ctx.lineWidth = 5;
      ctx.strokeText('GO ➜', VW - 22, 140); ctx.fillText('GO ➜', VW - 22, 140);
    }
    if (game.msgT > 0) bigText(game.msg, VH * 0.36, 24, Math.min(1, game.msgT * 2));
  }
  function bar(x, y, w, h, f, col) {
    ctx.fillStyle = '#000'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#3a3a3a'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = col; ctx.fillRect(x, y, w * clamp(f, 0, 1), h);
  }
  function miniPeanut(x, y) {
    ctx.fillStyle = '#e6e6e6'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(x - 3, y, 4, 3.5, 0, 0, Math.PI * 2); ctx.ellipse(x + 3, y, 4.3, 3.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  function bigText(t, y, size, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.textAlign = 'center'; ctx.font = `${size}px ${FONT}`;
    ctx.lineWidth = Math.max(4, size / 6); ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff'; ctx.lineJoin = 'round';
    ctx.strokeText(t, VW / 2, y); ctx.fillText(t, VW / 2, y); ctx.restore();
  }

  // --- film effects ---
  let grainC = null, vignetteC = null;
  function makeFilm() {
    grainC = document.createElement('canvas'); grainC.width = grainC.height = 160;
    const g = grainC.getContext('2d'), id = g.createImageData(160, 160);
    for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() < 0.5 ? 0 : 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = Math.random() * 70; }
    g.putImageData(id, 0, 0);
    vignetteC = document.createElement('canvas'); vignetteC.width = canvas.width; vignetteC.height = canvas.height;
    const v = vignetteC.getContext('2d');
    const gr = v.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.height * 0.35, canvas.width / 2, canvas.height / 2, Math.hypot(canvas.width, canvas.height) * 0.6);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.55)');
    v.fillStyle = gr; v.fillRect(0, 0, canvas.width, canvas.height);
  }
  function drawFilm() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (settings.grain) {
      const pat = ctx.createPattern(grainC, 'repeat');
      ctx.save(); ctx.globalAlpha = 0.5; ctx.translate(-Math.random() * 160, -Math.random() * 160);
      ctx.fillStyle = pat; ctx.fillRect(0, 0, canvas.width + 160, canvas.height + 160); ctx.restore();
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.045})`; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (Math.random() < 0.07) { ctx.fillStyle = 'rgba(230,230,230,0.22)'; ctx.fillRect(Math.random() * canvas.width, 0, Math.max(1, dpr), canvas.height); }
      if (Math.random() < 0.03) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, rand(1, 3) * dpr, 0, 7); ctx.fill(); }
    }
    ctx.drawImage(vignetteC, 0, 0);
  }

  function drawTitle() {
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(0, 0, VW, VH);
    ctx.fillStyle = '#3a3a3a'; ctx.beginPath(); ctx.arc(VW / 2, VH * 0.5, VH * 0.46, 0, Math.PI * 2); ctx.fill();
    const ok = ART.p34nut.img && ART.wicks_std.img;
    if (ok) {
      const bob = Math.sin(game.t * 2) * 3;
      drawSprite(sprite('wicks_brute', 150), VW / 2 + 150, VH * 0.9, -1, { sx: 1.22, alpha: 0.95 });
      drawSprite(sprite('wicks_runt', 74), VW / 2 + 215, VH * 0.93, -1);
      drawSprite(sprite('wicks_std', 106), VW / 2 - 175, VH * 0.92, 1);
      drawSprite(sprite('p34nut', 190), VW / 2 - 20, VH * 0.95 + bob * 0.3, 1, { sy: 1 + 0.01 * Math.sin(game.t * 3) });
    }
    bigText('P34NUT', 74, 62, 1);
    ctx.save(); ctx.font = `15px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#ba0000'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
    ctx.strokeText('VS THE WICKSEXTRA', VW / 2, 98); ctx.fillText('VS THE WICKSEXTRA', VW / 2, 98); ctx.restore();
    if (game.mode === 'loading') bigText(game.loadErr || 'Loading…', VH * 0.6, 18, 1);
    else if (!game.armed) bigText(touchUI ? 'Tap to begin' : 'Press Enter to begin', VH * 0.6, 20, 0.55 + 0.45 * Math.abs(Math.sin(game.t * 2.5)));
    else if (Math.floor(game.t * 2) % 2 === 0) bigText(touchUI ? 'Tap to start' : 'Press Enter to start', VH * 0.6, 20, 1);
  }

  const superBtn = document.getElementById('bSuper');
  let superBtnReady = false, bananaBtnOn = false;
  const bananaBtn = document.getElementById('bBanana');
  function render() {
    const ready = !!player && game.mode === 'play' && player.energy >= 100 && !(player.superT > 0);
    if (ready !== superBtnReady) { superBtnReady = ready; superBtn.classList.toggle('ready', ready); }
    const bOn = !!player && game.mode === 'play' && player.boomerang;
    if (bOn !== bananaBtnOn) { bananaBtnOn = bOn; bananaBtn.style.display = bOn ? 'block' : 'none'; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const k = scale * dpr;
    const sh = game.shake > 0 ? [rand(-1, 1) * game.shake, rand(-1, 1) * game.shake] : [0, 0];
    ctx.setTransform(k, 0, 0, k, offX * dpr + sh[0] * k, offY * dpr + sh[1] * k);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();
    if (game.mode === 'title' || game.mode === 'loading' || !player) { drawTitle(); }
    else {
      drawWorld();
      ctx.save(); ctx.translate(-Math.round(game.camX * 10) / 10, 0);
      const list = [...game.pickups.map(o => ({ z: o.z - 1, f: () => drawPickup(o) })), ...game.enemies.map(e => ({ z: e.z, f: () => drawEnemy(e) })), ...game.shots.map(o => ({ z: o.z, f: () => drawShot(o) })), ...game.secrets.map(o => ({ z: o.z - 0.5, f: () => drawSecret(o) })),
        ...(game.boomer ? [{ z: game.boomer.z, f: () => drawBoomer(game.boomer) }] : []), { z: player.z + 0.01, f: () => drawPlayer(player) }];
      for (const s of game.strikes) drawStrikeMark(s);
      list.sort((a, b) => a.z - b.z).forEach(o => o.f());
      for (const s of game.strikes) drawBolt(s);
      for (const f of game.fx) drawFx(f);
      ctx.restore();
      drawHUD();
      if (game.mode === 'over') { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, VW, VH); bigText('GAME OVER', VH * 0.42, 52, 1); bigText('Score ' + game.score, VH * 0.56, 20, 1); if (game.overT > 1.2) bigText(touchUI ? 'Tap to try again' : 'Press Enter to try again', VH * 0.7, 17, Math.floor(game.t * 2) % 2 ? 1 : 0.4); }
      if (game.mode === 'clear') { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, VW, VH); bigText('STAGE CLEAR!', VH * 0.42, 50, 1); bigText('Score ' + game.score, VH * 0.56, 20, 1); if (game.overT > 1.2) bigText(touchUI ? 'Tap to play again' : 'Press Enter to play again', VH * 0.7, 17, Math.floor(game.t * 2) % 2 ? 1 : 0.4); }
    }
    ctx.restore();
    drawFilm();
  }

  // ---------- sizing & loop ----------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const cw = innerWidth, ch = innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    VW = clamp(VH * cw / ch, 480, 900);
    scale = Math.min(cw / VW, ch / VH);
    offX = (cw - VW * scale) / 2; offY = (ch - VH * scale) / 2;
    rasterCache.clear();
    makeFilm();
  }
  addEventListener('resize', resize);
  resize();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
    if (game.mode === 'title' || game.mode === 'loading') game.t += dt; else update(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  (async () => {
    try {
      await Promise.all([document.fonts && document.fonts.load ? document.fonts.load(`20px "Luckiest Guy"`).catch(() => {}) : 0,
        ...Object.values(ART).map(loadSvg)]);
      rasterCache.clear();
      game.mode = 'title';
    } catch (err) {
      game.loadErr = 'Could not load the art. Open this page from a web server.';
      console.error(err);
    }
  })();

  window.P34 = { SAMPLES, WAVES, SECRETS, game, get player() { return player; }, input, press, newGame, DEFS, music, get actx() { return actx; } };
})();
