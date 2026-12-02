/* ══════════════════════════════════════════════════════════
   FRUIT SLASH — Juego 1
   Controlá la cuchilla con el DEDO ÍNDICE frente a la cámara.
   Esquivá las bombas. Calibración obligatoria antes de jugar.
   ══════════════════════════════════════════════════════════ */
window.FruitSlash = (function () {
  'use strict';

  const W = 900, H = 600;
  const GRAVITY = 1500;
  const GAME_SECONDS = 75;
  const FRUITS_PER_LEVEL = 12;

  // ── Sprites pixel-art pre-renderizados ──────────────────────────
  function makeSprite(w, h, drawFn) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    drawFn(g);
    return c;
  }

  const sprites = {};

  function buildSprites() {
    // Sandía (rodaja)
    sprites.watermelon = makeSprite(24, 16, (g) => {
      g.fillStyle = '#2fbf4f'; g.beginPath(); g.arc(12, 2, 11, 0, Math.PI); g.fill();
      g.fillStyle = '#eaffea'; g.beginPath(); g.arc(12, 2, 8.6, 0, Math.PI); g.fill();
      g.fillStyle = '#ff4757'; g.beginPath(); g.arc(12, 2, 7.2, 0, Math.PI); g.fill();
      g.fillStyle = '#241f1f';
      g.fillRect(7, 6, 2, 2); g.fillRect(12, 9, 2, 2); g.fillRect(16, 5, 2, 2);
    });
    // Manzana
    sprites.apple = makeSprite(20, 22, (g) => {
      g.fillStyle = '#ff3131';
      g.fillRect(3, 5, 14, 4); g.fillRect(1, 9, 18, 8); g.fillRect(3, 17, 14, 3);
      g.fillStyle = '#c81e1e';
      g.fillRect(3, 17, 14, 3);
      g.fillStyle = '#ff8a8a'; g.fillRect(4, 7, 4, 8);
      g.fillStyle = '#5a3a1e'; g.fillRect(9, 1, 2, 5);
      g.fillStyle = '#39ff14'; g.fillRect(11, 0, 6, 3);
    });
    // Banana
    sprites.banana = makeSprite(22, 16, (g) => {
      g.strokeStyle = '#ffe600'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(3, 3); g.quadraticCurveTo(4, 13, 19, 13); g.stroke();
      g.strokeStyle = '#e6c800'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(4, 5); g.quadraticCurveTo(6, 12, 17, 12); g.stroke();
      g.fillStyle = '#5a3a1e'; g.fillRect(1, 1, 4, 3); g.fillRect(17, 12, 4, 3);
    });
    // Naranja
    sprites.orange = makeSprite(18, 19, (g) => {
      g.fillStyle = '#ff9f1c';
      g.fillRect(2, 4, 14, 3); g.fillRect(0, 7, 18, 8); g.fillRect(2, 15, 14, 3);
      g.fillStyle = '#e07b00'; g.fillRect(2, 15, 14, 3);
      g.fillStyle = '#ffc46b'; g.fillRect(3, 6, 5, 5);
      g.fillStyle = '#5a3a1e'; g.fillRect(8, 1, 2, 4);
      g.fillStyle = '#39ff14'; g.fillRect(10, 0, 5, 3);
    });
    // Frutilla
    sprites.strawberry = makeSprite(18, 20, (g) => {
      g.fillStyle = '#ff3b5c';
      g.fillRect(2, 6, 14, 4); g.fillRect(1, 10, 16, 4); g.fillRect(3, 14, 12, 3); g.fillRect(6, 17, 6, 2);
      g.fillStyle = '#39ff14'; g.fillRect(3, 2, 12, 4); g.fillRect(7, 0, 4, 2);
      g.fillStyle = '#ffe600';
      g.fillRect(5, 9, 2, 2); g.fillRect(11, 8, 2, 2); g.fillRect(8, 13, 2, 2); g.fillRect(4, 13, 2, 2); g.fillRect(12, 13, 2, 2);
    });
    // Uvas
    sprites.grapes = makeSprite(18, 21, (g) => {
      g.fillStyle = '#5a3a1e'; g.fillRect(8, 0, 2, 5);
      g.fillStyle = '#b537f5';
      const rows = [[7, 4], [3, 8], [11, 8], [0, 12], [7, 12], [13, 12]];
      for (const [x, y] of rows) { g.beginPath(); g.arc(x + 3, y + 3, 3.4, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#d98cff';
      g.fillRect(5, 6, 2, 2); g.fillRect(12, 9, 2, 2); g.fillRect(6, 13, 2, 2);
    });
    // Bomba
    sprites.bomb = makeSprite(20, 22, (g) => {
      g.fillStyle = '#8a8a9e'; g.fillRect(8, 0, 4, 3);
      g.fillStyle = '#3a3a4e'; g.fillRect(6, 3, 8, 4);
      g.fillStyle = '#16161f';
      g.fillRect(3, 7, 14, 3); g.fillRect(1, 10, 18, 8); g.fillRect(3, 18, 14, 3);
      g.fillStyle = '#4a4a62'; g.fillRect(4, 9, 5, 4);
    });
    // Cereza (respaldo)
    sprites.cherry = makeSprite(18, 20, (g) => {
      g.fillStyle = '#7a4a1e'; g.fillRect(8, 0, 2, 8);
      g.fillStyle = '#d92b4b';
      g.beginPath(); g.arc(5, 13, 5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(13, 15, 4.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff8fa3'; g.fillRect(3, 10, 2, 2); g.fillRect(11, 12, 2, 2);
    });
  }

  // Frutas del pack "Fruits Asset" (16x16 con contorno, estilo 8 bits)
  const FRUIT_TYPES = [
    { key: 'blueberry',   label: 'Arándano',      juice: '#3b5bdb', radius: 26, points: 25 },
    { key: 'cherry',      label: 'Cereza',        juice: '#d92b4b', radius: 27, points: 25 },
    { key: 'kiwi',        label: 'Kiwi',          juice: '#8bc34a', radius: 28, points: 20 },
    { key: 'strawberry',  label: 'Frutilla',      juice: '#ff3b5c', radius: 28, points: 20 },
    { key: 'tomato',      label: 'Tomate',        juice: '#ff3131', radius: 29, points: 20 },
    { key: 'pear',        label: 'Pera',          juice: '#9ccc65', radius: 30, points: 15 },
    { key: 'mandarin',    label: 'Mandarina',     juice: '#ff9f1c', radius: 29, points: 15 },
    { key: 'peach',       label: 'Durazno',       juice: '#ffab91', radius: 30, points: 15 },
    { key: 'apple',       label: 'Manzana verde', juice: '#aed581', radius: 31, points: 10 },
    { key: 'orange',      label: 'Naranja',       juice: '#ff9f1c', radius: 31, points: 10 },
    { key: 'banana',      label: 'Banana',        juice: '#ffe600', radius: 33, points: 10 },
    { key: 'coconut',     label: 'Coco',          juice: '#efebe9', radius: 32, points: 10 },
    { key: 'pomegranate', label: 'Granada',       juice: '#c62828', radius: 32, points: 10 },
  ];

  // ── Assets de frutas (pack "2D - 78 Fruits") ────────────────────
  const fruitArt = { ready: false, images: {} };

  function loadFruitArt() {
    const base = '/assets/fruit-slash/';
    return Promise.all(FRUIT_TYPES.map((t) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => { fruitArt.images[t.key] = img; resolve(true); };
        img.onerror = () => resolve(false);
        img.src = base + 'fruit-' + t.key + '.png';
      })
    )).then(() => {
      // Solo activamos el arte si TODAS las frutas cargaron (si no, respaldo completo)
      fruitArt.ready = FRUIT_TYPES.every((t) => !!fruitArt.images[t.key]);
    }).catch(() => { fruitArt.ready = false; });
  }

  /** Sprite de una fruta: del pack si está listo, si no el respaldo pixel. */
  const genericFruits = {};
  function fruitSprite(type) {
    if (fruitArt.ready && fruitArt.images[type.key]) return fruitArt.images[type.key];
    if (sprites[type.key]) return sprites[type.key];
    // Respaldo genérico: fruta redonda del color del jugo con hojita
    if (!genericFruits[type.key]) {
      genericFruits[type.key] = makeSprite(20, 20, (g) => {
        g.fillStyle = type.juice;
        g.fillRect(3, 4, 14, 4); g.fillRect(1, 8, 18, 8); g.fillRect(3, 16, 14, 3);
        g.fillStyle = 'rgba(255, 255, 255, 0.45)';
        g.fillRect(4, 7, 4, 5);
        g.fillStyle = '#5a3a1e'; g.fillRect(9, 1, 2, 3);
        g.fillStyle = '#39ff14'; g.fillRect(11, 0, 5, 3);
      });
    }
    return genericFruits[type.key];
  }

  // ── Bomba (pack "Lit Bomb", variante fire): cuerpo + llama + brillo ──
  // Poses 1..4 (1 y 3 al recto; 2 y 4 inclinadas); la punta de la mecha
  // cambia por pose según la tabla del pack (16x16).
  const BOMB_TIPS = [[8, 1], [6, 0], [8, 1], [10, 0]];
  const bombArt = { ready: false, frames: [], flames: [], glow: null };

  function loadBombArt() {
    const base = '/assets/fruit-slash/';
    const load = (src) => new Promise((res) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => res(null);
      img.src = src;
    });
    return Promise.all([
      ...['1', '2', '3', '4'].map((n) => load(base + 'bomb-frame-' + n + '.png')),
      ...['1', '2', '3', '4'].map((n) => load(base + 'bomb-flame-' + n + '.png')),
      load(base + 'bomb-glow.png'),
    ]).then((imgs) => {
      const frames = imgs.slice(0, 4);
      const flames = imgs.slice(4, 8);
      const glowImg = imgs[8];
      if (frames.some((f) => !f) || flames.some((f) => !f)) return; // se queda el respaldo clásico
      bombArt.frames = frames;
      bombArt.flames = flames;
      if (glowImg) {
        // El brillo viene en blanco con el desvanecido en alfa: se tiñe de rojo
        const c = document.createElement('canvas');
        c.width = glowImg.width;
        c.height = glowImg.height;
        const g = c.getContext('2d');
        g.drawImage(glowImg, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = '#ff0d0d';
        g.fillRect(0, 0, c.width, c.height);
        bombArt.glow = c;
      }
      bombArt.ready = true;
    }).catch(() => { bombArt.ready = false; });
  }

  /** Bomba animada: brillo aditivo + cuerpo con poses + llama en la mecha. */
  function drawBomb(ent) {
    const size = ent.radius * 2;
    const s = size / 16;
    const x0 = ent.x - size / 2;
    const y0 = ent.y - size / 2;
    const pose = Math.floor(animClock * 7) % 4;
    const tip = BOMB_TIPS[pose];

    if (bombArt.glow) {
      const gs = 32 * s;
      const gx = x0 + tip[0] * s;
      const gy = y0 + (tip[1] + 1 - 4) * s;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7 + Math.sin(animClock * 9) * 0.2;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bombArt.glow, gx - gs / 2, gy - gs / 2, gs, gs);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bombArt.frames[pose], x0, y0, size, size);

    // Llama (6x8) anclada al fondo-centro de la punta con 1 px de solape
    const flame = bombArt.flames[Math.floor(animClock * 10) % 4];
    ctx.drawImage(flame, x0 + (tip[0] - 3) * s, y0 + (tip[1] + 1 - 8) * s, 6 * s, 8 * s);
  }

  // ── Estado del módulo ───────────────────────────────────────────
  let canvas = null, ctx = null, stageEl = null;
  let raf = null;
  let running = false;
  let paused = false;
  let over = false;
  let bgCache = null;

  let score = 0;
  let lives = 3;
  let level = 1;
  let timeLeft = GAME_SECONDS;
  let fruitsSliced = 0;
  let bestCombo = 0;

  let entities = [];   // frutas y bombas vivas
  let halves = [];     // mitades volando tras el corte
  let particles = [];
  let texts = [];      // puntajes flotantes
  let rings = [];      // ondas de choque expansivas
  let trail = [];      // estela del tajo
  let handPos = null;  // última posición lógica del dedo índice (o null)
  let swipeCount = 0;
  let spawnTimer = 0;
  let shakeT = 0;
  let flashT = 0;
  let animClock = 0;   // reloj de animación (bomba, etc.)
  let lastTime = 0;
  let lastWholeSecond = GAME_SECONDS;
  let endTimer = null;
  let onGameOver = null;
  let onLevelUp = null;

  // ── Calibración (obligatoria antes de cada partida) ─────────────
  // 7 objetivos en ruta en forma de Z: arriba-izquierda → arriba-derecha →
  // abajo-izquierda → abajo-derecha (barre todo el campo de arte).
  const CALIB_POINTS = [
    [0.50, 0.50],
    [0.20, 0.30],
    [0.80, 0.30],
    [0.20, 0.72],
    [0.80, 0.72],
    [0.44, 0.22],
    [0.56, 0.62],
  ];
  const CALIB_DWELL = 0.35;      // segundos de contacto para validar un objetivo
  const CALIB_RADIUS = 46;       // radio de toque válido
  let mode = 'play';             // 'calibrate' | 'play'
  let calibIndex = 0;
  let calibDwell = 0;
  let calibPulse = 0;
  let handLostT = 0;             // tiempo sin detectar la mano (para el aviso)
  let calibFlash = 0;            // destello al completar un objetivo
  let calibHolding = false;      // el dedo está dentro del círculo válido

  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  const $ = (sel) => document.querySelector(sel);

  // ── Fondo pre-renderizado (synthwave) ───────────────────────────
  function buildBackground() {
    bgCache = makeSprite(W, H, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#12082a');
      grad.addColorStop(0.42, '#2b1148');
      grad.addColorStop(0.62, '#4a154b');
      grad.addColorStop(0.78, '#a03a63');
      grad.addColorStop(1, '#ff9f1c');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);

      // Sol pixel con franjas
      const sunGrad = g.createLinearGradient(0, 260, 0, 450);
      sunGrad.addColorStop(0, '#ffe600');
      sunGrad.addColorStop(0.55, '#ff9f1c');
      sunGrad.addColorStop(1, '#ff2bd6');
      g.fillStyle = sunGrad;
      g.beginPath(); g.arc(W / 2, 445, 120, Math.PI, 0); g.fill();
      g.fillStyle = '#2b1148';
      const slits = [[392, 10], [408, 8], [422, 6], [434, 4]];
      for (const [y, h] of slits) g.fillRect(W / 2 - 130, y, 260, h);

      // Montañas lejanas (siluetas pixeladas)
      g.fillStyle = '#241040';
      g.beginPath();
      g.moveTo(0, 445);
      const ridge1 = [[60, 380], [120, 430], [185, 350], [250, 440], [320, 395], [390, 445]];
      for (const [x, y] of ridge1) g.lineTo(x, y);
      g.lineTo(450, 445); g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(W, 445);
      const ridge2 = [[840, 385], [775, 425], [705, 355], [640, 445], [575, 400]];
      for (const [x, y] of ridge2) g.lineTo(x, y);
      g.lineTo(450, 445); g.closePath(); g.fill();

      // Suelo: línea de horizonte + grilla en perspectiva
      g.fillStyle = '#0d0d2b';
      g.fillRect(0, 445, W, H - 445);
      g.strokeStyle = '#05f1ff';
      g.shadowColor = '#05f1ff';
      g.shadowBlur = 12;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 446); g.lineTo(W, 446); g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255, 43, 214, 0.5)';
      g.lineWidth = 2;
      const vpX = W / 2, vpY = 446;
      for (let i = -8; i <= 8; i++) {
        g.beginPath(); g.moveTo(vpX, vpY); g.lineTo(vpX + i * 150, H); g.stroke();
      }
      const hLines = [462, 482, 506, 534, 568];
      for (const y of hLines) { g.globalAlpha = 0.7; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      g.globalAlpha = 1;
    });
  }

  // ── HUD (DOM) ───────────────────────────────────────────────────
  function popEl(el) {
    if (!el) return;
    el.classList.remove('hud-pop');
    void el.offsetWidth; // reinicia la animación
    el.classList.add('hud-pop');
  }

  function updateHud() {
    const s = $('#fruit-hud-score'), t = $('#fruit-hud-time'), l = $('#fruit-hud-level');
    if (s && s.textContent !== String(score)) { s.textContent = score; popEl(s); }
    if (t) t.textContent = Math.max(0, Math.ceil(timeLeft));
    if (l && l.textContent !== String(level)) { l.textContent = level; popEl(l); }
  }

  function updateLivesHud() {
    const box = $('#fruit-hud-lives');
    if (!box) return;
    let html = '';
    for (let i = 0; i < 3; i++) {
      const on = i < lives;
      html += `<svg class="life-icon" viewBox="0 0 16 14" aria-hidden="true"><path fill="${on ? '#ff3131' : '#3a3a4e'}" d="M4 0h3v2h2V0h3v2h2v5h-2v2h-2v2h-2v2H6v-2H4V9H2V7H0V2h4z" transform="scale(1)"/></svg>`;
    }
    box.innerHTML = html;
  }

  function showBanner(text, color) {
    const banner = $('#fruit-banner');
    if (!banner) return;
    banner.textContent = text;
    banner.style.color = color || '#ffe600';
    banner.classList.remove('hidden');
    banner.style.animation = 'none';
    void banner.offsetWidth; // reiniciar animación
    banner.style.animation = '';
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(() => banner.classList.add('hidden'), 1500);
  }

  // ── Spawneo ─────────────────────────────────────────────────────
  function spawnInterval() {
    return Math.max(0.34, 1.05 * Math.pow(0.88, level - 1));
  }
  function bombChance() {
    return Math.min(0.34, 0.10 + level * 0.045);
  }

  function spawnEntity() {
    const isBomb = Math.random() < bombChance();
    const type = isBomb ? null : pick(FRUIT_TYPES);
    const fromLeft = Math.random() < 0.5;
    const x = fromLeft ? rand(60, W * 0.35) : rand(W * 0.65, W - 60);
    const speedScale = 1 + (level - 1) * 0.09;
    entities.push({
      isBomb,
      type,
      x,
      y: H + 50,
      vx: (fromLeft ? 1 : -1) * rand(60, 260) + rand(-40, 40),
      vy: -rand(1150, 1500) * speedScale,
      rot: rand(0, Math.PI * 2),
      spin: rand(-2.6, 2.6),
      radius: isBomb ? 30 : type.radius,
      wob: rand(0, Math.PI * 2),
    });
  }

  function spawnWave() {
    let count = 1;
    if (Math.random() < 0.38 + level * 0.05) count += 1;
    if (level >= 3 && Math.random() < 0.35) count += 1;
    for (let i = 0; i < count; i++) spawnEntity();
  }

  // ── Corte ───────────────────────────────────────────────────────
  function segmentHitsCircle(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const px = x1 + t * dx, py = y1 + t * dy;
    const ddx = cx - px, ddy = cy - py;
    return ddx * ddx + ddy * ddy <= r * r;
  }

  function spawnJuice(x, y, color, n) {
    for (let i = 0; i < (n || 16); i++) {
      particles.push({
        x, y,
        vx: rand(-320, 320),
        vy: rand(-380, 120),
        size: pick([2, 3, 4, 5]),
        color: Math.random() < 0.3 ? '#ffffff' : color,
        life: rand(0.5, 0.95),
        maxLife: 0.95,
      });
    }
  }

  function spawnExplosion(x, y) {
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(80, 520);
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 120,
        size: pick([3, 4, 6, 8]),
        color: pick(['#ff9f1c', '#ffe600', '#ff3131', '#f5f3ff', '#3a3a4e']),
        life: rand(0.5, 1.1),
        maxLife: 1.1,
      });
    }
  }

  /** Onda de choque expansiva para explosiones y cortes. */
  function spawnRing(x, y, color, maxR) {
    rings.push({ x, y, r: 8, vr: 480, life: 0.55, maxLife: 0.55, color: color || '#ffe600', maxR: maxR || 140 });
  }

  function addText(x, y, text, color, size) {
    texts.push({ x, y, text, color: color || '#ffe600', size: size || 26, vy: -95, life: 1.05 });
  }

  function sliceEntity(ent) {
    if (ent.isBomb) {
      lives -= 1;
      shakeT = 0.55;
      flashT = 0.45;
      spawnExplosion(ent.x, ent.y);
      spawnRing(ent.x, ent.y, '#ff9f1c', 160);
      spawnRing(ent.x, ent.y, '#ffffff', 100);
      addText(ent.x, ent.y, '¡BOMBA!', '#ff3131', 40);
      if (window.AudioSys) { AudioSys.sfx.bomb(); }
      updateLivesHud();
      updateHud();
      if (lives <= 0) finishGame();
      return;
    }

    fruitsSliced += 1;
    swipeCount += 1;
    scheduleComboEnd();
    const pts = ent.type.points;
    score += pts;
    spawnJuice(ent.x, ent.y, ent.type.juice, 18);
    spawnRing(ent.x, ent.y, ent.type.juice, 62);
    addText(ent.x, ent.y - 10, `+${pts}`, '#ffffff', 24);

    // Dos mitades que caen girando
    for (const dir of [-1, 1]) {
      halves.push({
        sprite: fruitSprite(ent.type),
        x: ent.x,
        y: ent.y,
        vx: ent.vx * 0.35 + dir * rand(60, 160),
        vy: ent.vy * 0.35 - rand(40, 140),
        rot: ent.rot,
        spin: dir * rand(2.5, 5),
        dir,
        life: 1.15,
        w: ent.type.radius * 2,
      });
    }

    if (window.AudioSys) AudioSys.sfx.slice();

    // Subida de nivel cada X frutas
    if (fruitsSliced >= level * FRUITS_PER_LEVEL) {
      level += 1;
      score += 100;
      showBanner(`¡NIVEL ${level}!  +100`, '#39ff14');
      if (window.AudioSys) AudioSys.sfx.levelUp();
      if (typeof onLevelUp === 'function') onLevelUp({ game: 'fruit-slash', level, score });
    }
    updateHud();
  }

  function checkSlices(x1, y1, x2, y2) {
    for (let i = entities.length - 1; i >= 0; i--) {
      const ent = entities[i];
      if (segmentHitsCircle(x1, y1, x2, y2, ent.x, ent.y, ent.radius)) {
        entities.splice(i, 1);
        sliceEntity(ent);
      }
    }
  }

  function endSwipe() {
    if (swipeCount >= 3) {
      const bonus = swipeCount * 15;
      score += bonus;
      bestCombo = Math.max(bestCombo, swipeCount);
      showBanner(`¡COMBO x${swipeCount}!  +${bonus}`, '#05f1ff');
      if (window.AudioSys) AudioSys.sfx.combo();
      updateHud();
    } else {
      bestCombo = Math.max(bestCombo, swipeCount);
    }
    swipeCount = 0;
  }

  // ── Mano (MediaPipe): seguimiento rápido del dedo ───────────────
  /** Posición lógica cruda del dedo índice, espejada como en la vista previa. */
  function currentHandPoint() {
    if (!window.CameraSys) return null;
    const lm = CameraSys.detectHand();
    if (!lm || !lm[8]) return null;
    return { x: (1 - lm[8].x) * W, y: lm[8].y * H };
  }

  const clamp01 = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Estado del seguimiento: muestras crudas + velocidad + posición suavizada
  let rawHand = null;        // última muestra del detector
  let handVel = { x: 0, y: 0 };
  let handSeenT = 0;         // tiempo sin detección
  let lastSampleT = 0;       // cuándo llegó la última muestra cruda
  let smoothHand = null;     // posición que se dibuja (60 fps, sin saltos)

  /**
   * El detector corre a la velocidad de la cámara (~30 fps) y con latencia.
   * Para que el puntero se sienta rápido: se predice la posición futura con
   * la velocidad del dedo y se interpola cada cuadro (60 fps) hacia ese punto.
   */
  function updateHandTracking(dt) {
    const p = currentHandPoint();
    const now = performance.now();

    if (p) {
      if (rawHand) {
        const dtH = (now - lastSampleT) / 1000;
        if (dtH > 0.008 && dtH < 0.2) {
          const vx = clamp01((p.x - rawHand.x) / dtH, -2800, 2800);
          const vy = clamp01((p.y - rawHand.y) / dtH, -2800, 2800);
          // Suavizado de velocidad: evita saltos por glitches de detección
          handVel.x += (vx - handVel.x) * 0.55;
          handVel.y += (vy - handVel.y) * 0.55;
        }
      }
      rawHand = p;
      lastSampleT = now;
      handSeenT = 0;
    } else {
      handSeenT += dt;
      if (handSeenT > 0.3) {
        rawHand = null;
        smoothHand = null;
        handVel.x = 0;
        handVel.y = 0;
      }
    }

    if (!rawHand) { handPos = null; return; }

    // Predicción (~55 ms) para compensar la latencia del detector
    const predX = clamp01(rawHand.x + handVel.x * 0.055, -10, W + 10);
    const predY = clamp01(rawHand.y + handVel.y * 0.055, -10, H + 10);

    if (!smoothHand) smoothHand = { x: predX, y: predY };
    // Interpolación rápida y firme hacia la posición predicha (60 fps)
    const k = Math.min(1, dt * 32);
    smoothHand.x += (predX - smoothHand.x) * k;
    smoothHand.y += (predY - smoothHand.y) * k;
    handPos = smoothHand;
  }

  function addTrailPoint(p) {
    const last = trail[trail.length - 1];
    trail.push({ x: p.x, y: p.y, t: performance.now() });
    if (trail.length > 36) trail.shift();
    if (last) checkSlices(last.x, last.y, p.x, p.y);
  }

  /** Destello de partículas al validar un objetivo de calibración. */
  function spawnCalibBurst(x, y) {
    for (let i = 0; i < 22; i++) {
      const a = (Math.PI * 2 * i) / 22;
      particles.push({
        x, y,
        vx: Math.cos(a) * 210,
        vy: Math.sin(a) * 210,
        size: pick([3, 4, 5]),
        color: pick(['#39ff14', '#05f1ff', '#ffe600', '#ffffff']),
        life: rand(0.4, 0.8),
        maxLife: 0.8,
      });
    }
  }

  // ── Calibración ───────────────────────────────────────────────────
  function resetCalibration() {
    mode = 'calibrate';
    calibIndex = 0;
    calibDwell = 0;
    calibPulse = 0;
    handLostT = 0;
    calibFlash = 0;
    calibHolding = false;
  }

  function calibTarget() {
    const [fx, fy] = CALIB_POINTS[Math.min(calibIndex, CALIB_POINTS.length - 1)];
    return { x: fx * W, y: fy * H };
  }

  function updateCalibration(dt, hand) {
    calibPulse += dt;
    calibFlash = Math.max(0, calibFlash - dt);
    handLostT = hand ? 0 : handLostT + dt;

    if (!hand) {
      // Sin mano: se congela el progreso y el temporizador de agarre
      calibHolding = false;
      calibDwell = 0;
      return;
    }

    const target = calibTarget();
    const dist = Math.hypot(hand.x - target.x, hand.y - target.y);
    const isClose = dist < CALIB_RADIUS;
    if (isClose && !calibHolding && !over) {
      showBanner('MANTENÉ AHÍ…', '#05f1ff');
    }
    calibHolding = isClose;

    if (isClose) {
      calibDwell += dt;
      if (calibDwell >= CALIB_DWELL) {
        spawnCalibBurst(target.x, target.y);
        spawnRing(target.x, target.y, '#39ff14', 80);
        if (window.AudioSys) AudioSys.sfx.coin();
        calibIndex += 1;
        calibDwell = 0;
        calibHolding = false;
        calibFlash = 0.35;
        if (calibIndex >= CALIB_POINTS.length) {
          mode = 'play';
          showBanner('¡LISTO! A CORTAR', '#39ff14');
          if (window.AudioSys) AudioSys.sfx.levelUp();
          spawnTimer = 0.7;
        }
      }
    } else {
      calibDwell = Math.max(0, calibDwell - dt * 3.0);
    }
  }

  // Combo: frutas cortadas dentro de una ventana de 450 ms cuentan como un tajo
  let comboResetTimer = null;
  function scheduleComboEnd() {
    clearTimeout(comboResetTimer);
    comboResetTimer = setTimeout(endSwipe, 450);
  }

  // ── Loop principal ──────────────────────────────────────────────
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    animClock += dt;
    if (window.CameraSys) CameraSys.drawHandPreview();
    if (paused) { render(); return; }

    // Seguimiento del dedo índice (rápido, para calibración y juego)
    updateHandTracking(dt);

    if (mode === 'calibrate') {
      updateCalibration(dt, handPos);
      updateFx(dt);
      render();
      return;
    }

    if (handPos && !over) addTrailPoint(handPos);

    if (!over) {
      timeLeft -= dt;
      const whole = Math.ceil(timeLeft);
      if (whole !== lastWholeSecond) { lastWholeSecond = whole; updateHud(); }
      if (timeLeft <= 0) { timeLeft = 0; finishGame(); }

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnWave();
        spawnTimer = spawnInterval() * rand(0.72, 1.25);
      }
    }

    updatePhysics(dt);
    updateFx(dt);

    // Estela: descartar puntos viejos (un poco más larga para tajos rápidos)
    const cutoff = performance.now() - 150;
    while (trail.length && trail[0].t < cutoff) trail.shift();

    shakeT = Math.max(0, shakeT - dt);
    flashT = Math.max(0, flashT - dt);

    render();
  }

  function updatePhysics(dt) {
    // Física de entidades
    for (let i = entities.length - 1; i >= 0; i--) {
      const ent = entities[i];
      ent.vy += GRAVITY * dt;
      ent.x += ent.vx * dt;
      ent.y += ent.vy * dt;
      ent.rot += ent.spin * dt;
      if (ent.y > H + 90) entities.splice(i, 1);
    }
    // Mitades
    for (let i = halves.length - 1; i >= 0; i--) {
      const h = halves[i];
      h.vy += GRAVITY * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.rot += h.spin * dt;
      h.life -= dt;
      if (h.life <= 0 || h.y > H + 80) halves.splice(i, 1);
    }
  }

  function updateFx(dt) {
    // Partículas
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += GRAVITY * 0.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    // Textos flotantes
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.y += t.vy * dt;
      t.life -= dt;
      if (t.life <= 0) texts.splice(i, 1);
    }
    // Ondas de choque (se expanden y se desvanecen)
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.r += r.vr * dt;
      r.vr *= (1 - 2.4 * dt);
      r.life -= dt;
      if (r.life <= 0 || r.r >= r.maxR) rings.splice(i, 1);
    }
    const cutoff = performance.now() - 150;
    while (trail.length && trail[0].t < cutoff) trail.shift();
  }

  function render() {
    ctx.save();
    if (shakeT > 0) {
      const mag = shakeT * 22;
      ctx.translate(rand(-mag, mag), rand(-mag, mag));
    }
    ctx.drawImage(bgCache, 0, 0);

    // Grilla del piso en movimiento (efecto synthwave)
    const gridPhase = (performance.now() / 1500) % 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 43, 214, 0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const t = ((i / 7) + gridPhase) % 1;
      const y = 446 + (H - 446) * t * t;
      ctx.globalAlpha = 0.1 + 0.6 * t;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (mode === 'calibrate') {
      drawCalibration();
      drawParticles();
      drawRings();
      drawTexts();
      ctx.restore();
      return;
    }

    // Mitades de frutas cortadas
    for (const h of halves) {
      const alpha = Math.max(0, Math.min(1, h.life));
      ctx.globalAlpha = alpha;
      const w = h.w, hgt = h.w * 0.75;
      // Mitad superior
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rot);
      ctx.beginPath(); ctx.rect(-w, -hgt, w * 2, hgt); ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(h.sprite, -w / 2, -hgt / 2, w, hgt);
      ctx.restore();
      // Mitad inferior
      ctx.save();
      ctx.translate(h.x + h.dir * 6, h.y + 4);
      ctx.rotate(h.rot + h.dir * 0.35);
      ctx.beginPath(); ctx.rect(-w, 0, w * 2, hgt); ctx.clip();
      ctx.drawImage(h.sprite, -w / 2, -hgt / 2, w, hgt);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // Entidades (frutas / bombas)
    for (const ent of entities) {
      if (ent.isBomb && bombArt.ready) {
        drawBomb(ent);
        continue;
      }
      const spr = ent.isBomb ? sprites.bomb : fruitSprite(ent.type);
      const size = ent.radius * 2;
      ctx.save();
      ctx.translate(ent.x, ent.y);
      ctx.rotate(ent.rot);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spr, -size / 2, -size / 2, size, size);
      ctx.restore();
      // Mecha chispeante de la bomba
      if (ent.isBomb) {
        const fx = ent.x - Math.sin(ent.rot) * 26;
        const fy = ent.y - Math.cos(ent.rot) * 26 - 6;
        const flick = Math.random();
        ctx.fillStyle = flick < 0.33 ? '#ffe600' : flick < 0.66 ? '#ff9f1c' : '#ffffff';
        const s = 3 + Math.random() * 4;
        ctx.fillRect(fx - s / 2, fy - s / 2, s, s);
      }
    }

    drawParticles();
    drawRings();

    // Estela del tajo (doble línea con brillo, más ancha y vistosa)
    if (trail.length >= 2) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (const p of trail) ctx.lineTo(p.x, p.y);
        if (pass === 0) {
          ctx.strokeStyle = 'rgba(5, 241, 255, 0.38)';
          ctx.lineWidth = 24;
          ctx.shadowColor = '#05f1ff';
          ctx.shadowBlur = 22;
        } else {
          ctx.strokeStyle = '#f5f3ff';
          ctx.lineWidth = 7;
          ctx.shadowColor = '#ff2bd6';
          ctx.shadowBlur = 10;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    drawTexts();

    if (handPos && !over) drawFingerMarker(handPos);

    // Flash rojo de bomba
    if (flashT > 0) {
      ctx.fillStyle = `rgba(255, 49, 49, ${flashT * 0.55})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function drawRings() {
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 5 * (r.life / r.maxLife) + 1;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawTexts() {
    for (const t of texts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
      ctx.font = `${t.size}px 'Press Start 2P', monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#05051a';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawFingerMarker(pos) {
    ctx.save();
    ctx.strokeStyle = '#39ff14';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#39ff14';
    ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos.x - 20, pos.y); ctx.lineTo(pos.x - 12, pos.y);
    ctx.moveTo(pos.x + 12, pos.y); ctx.lineTo(pos.x + 20, pos.y);
    ctx.moveTo(pos.x, pos.y - 20); ctx.lineTo(pos.x, pos.y - 12);
    ctx.moveTo(pos.x, pos.y + 12); ctx.lineTo(pos.x, pos.y + 20);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pos.x - 2, pos.y - 2, 4, 4);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Flecha luminosa que apunta desde el objetivo actual hacia el siguiente. */
  function drawCalibArrow(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 60) return;
    const ux = dx / len, uy = dy / len;
    const start = 58;
    const end = len - 58;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 230, 0, 0.28)';
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -calibPulse * 60;
    ctx.beginPath();
    ctx.moveTo(from.x + ux * start, from.y + uy * start);
    ctx.lineTo(from.x + ux * (end - 16), from.y + uy * (end - 16));
    ctx.stroke();
    ctx.setLineDash([]);
    // Punta de flecha
    const hx = from.x + ux * end, hy = from.y + uy * end;
    const ang = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(255, 230, 0, 0.75)';
    ctx.beginPath();
    ctx.moveTo(hx + Math.cos(ang) * 14, hy + Math.sin(ang) * 14);
    ctx.lineTo(hx + Math.cos(ang + 2.6) * 11, hy + Math.sin(ang + 2.6) * 11);
    ctx.lineTo(hx + Math.cos(ang - 2.6) * 11, hy + Math.sin(ang - 2.6) * 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCalibration() {
    // Panel de instrucciones superior
    ctx.save();
    roundRect(W / 2 - 400, 16, 800, 108, 6);
    ctx.fillStyle = 'rgba(5, 5, 26, 0.82)';
    ctx.fill();
    ctx.strokeStyle = '#05f1ff';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#05f1ff';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe600';
    ctx.font = "22px 'Press Start 2P', monospace";
    ctx.fillText('CALIBRACIÓN', W / 2, 48);
    ctx.fillStyle = '#f5f3ff';
    ctx.font = "26px 'VT323', monospace";
    ctx.fillText(`Objetivo ${Math.min(calibIndex + 1, CALIB_POINTS.length)} de ${CALIB_POINTS.length} — tocá el círculo con la punta del dedo índice y mantenelo`, W / 2, 78);

    // Puntos de progreso
    const nPoints = CALIB_POINTS.length;
    for (let i = 0; i < nPoints; i++) {
      const dx = W / 2 + (i - (nPoints - 1) / 2) * 30;
      ctx.fillStyle = i < calibIndex ? '#39ff14' : '#232354';
      ctx.fillRect(dx - 5, 92, 10, 10);
      if (i < calibIndex) {
        ctx.strokeStyle = '#05051a';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(dx - 3, 97); ctx.lineTo(dx - 1, 100); ctx.lineTo(dx + 4, 94); ctx.stroke();
      }
    }

    // Objetivos ya validados
    for (let i = 0; i < calibIndex; i++) {
      const [fx, fy] = CALIB_POINTS[i];
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(fx * W, fy * H, 18, 0, Math.PI * 2); ctx.stroke();
    }

    // Flecha guía hacia el siguiente objetivo
    if (calibIndex < CALIB_POINTS.length - 1) {
      const [nfx, nfy] = CALIB_POINTS[calibIndex + 1];
      drawCalibArrow(calibTarget(), { x: nfx * W, y: nfy * H });
    }

    // Objetivo actual (círculo pulsante + anillo de agarre más grueso)
    const target = calibTarget();
    const pulse = 1 + Math.sin(calibPulse * 6) * 0.1;
    ctx.strokeStyle = '#05f1ff';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#05f1ff';
    ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(target.x, target.y, CALIB_RADIUS * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    const progress = calibDwell / CALIB_DWELL;
    if (progress > 0) {
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(target.x, target.y, CALIB_RADIUS - 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
    }
    ctx.fillStyle = '#ff2bd6';
    ctx.beginPath(); ctx.arc(target.x, target.y, 10, 0, Math.PI * 2); ctx.fill();

    // Avisos de mano perdida
    if (!handPos) {
      if (handLostT > 0.5) {
        ctx.fillStyle = '#ff3131';
        ctx.font = "20px 'Press Start 2P', monospace";
        ctx.fillText('MANO PERDIDA — BUSCÁ LA CÁMARA', W / 2, H - 90);
        ctx.font = "26px 'VT323', monospace";
        ctx.fillText('Acercá tu mano a la cámara con buena luz — el progreso se conserva', W / 2, H - 58);
      }
    } else {
      ctx.fillStyle = '#39ff14';
      ctx.font = "24px 'VT323', monospace";
      ctx.fillText('DEDO DETECTADO', W / 2, H - 48);
    }

    if (handPos) drawFingerMarker(handPos);
    ctx.restore();
  }

  function finishGame() {
    if (over) return;
    over = true;
    if (window.AudioSys) AudioSys.sfx.gameOver();
    const stats = {
      game: 'fruit-slash',
      score,
      level,
      fruits: fruitsSliced,
      bestCombo,
    };
    clearTimeout(endTimer);
    endTimer = setTimeout(() => {
      if (typeof onGameOver === 'function') onGameOver(stats);
    }, 950);
  }

  // ── API pública ─────────────────────────────────────────────────
  function init() {
    canvas = $('#fruit-canvas');
    if (!canvas) return false;
    ctx = canvas.getContext('2d');
    stageEl = $('#fruit-stage');
    buildSprites();
    loadFruitArt(); // asíncrono; el juego arranca igual con el respaldo
    loadBombArt();  // ídem para la bomba animada
    buildBackground();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && running && !over && !paused) setPaused(true);
    });
    return true;
  }

  function start(opts) {
    onGameOver = (opts && opts.onGameOver) || null;
    onLevelUp = (opts && opts.onLevelUp) || null;
    score = 0; lives = 3; level = 1; timeLeft = GAME_SECONDS;
    fruitsSliced = 0; bestCombo = 0;
    entities = []; halves = []; particles = []; texts = []; rings = []; trail = [];
    handPos = null; swipeCount = 0;
    resetCalibration();
    spawnTimer = 0.45;
    shakeT = 0; flashT = 0; animClock = 0;
    over = false; paused = false;
    lastTime = performance.now();
    lastWholeSecond = GAME_SECONDS;
    updateHud();
    updateLivesHud();
    $('#fruit-pause')?.classList.add('hidden');
    running = true;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    paused = false;
    cancelAnimationFrame(raf);
    clearTimeout(endTimer);
    clearTimeout(comboResetTimer);
  }

  function setPaused(value) {
    if (!running || over) return;
    paused = !!value;
    $('#fruit-pause')?.classList.toggle('hidden', !paused);
    if (!paused) lastTime = performance.now();
  }

  function togglePause() { setPaused(!paused); }
  function isPaused() { return paused; }

  return { init, start, stop, setPaused, togglePause, isPaused };
})();
