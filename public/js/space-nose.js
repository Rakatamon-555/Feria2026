/* ══════════════════════════════════════════════════════════
   SPACE NOSE — Juego 2
   Pilotá la nave con la NARIZ frente a la cámara.
   El cañón dispara automáticamente. Estilo Space Invaders.
   Calibración obligatoria antes de cada partida.
   ══════════════════════════════════════════════════════════ */
window.SpaceNose = (function () {
  'use strict';

  const W = 900, H = 620;
  const DEFENSE_BOTTOM = 502;  // base de los edificios
  const BREACH_Y = 452;        // línea de invasión
  const ALIEN_COLS = 8;
  const ALIEN_ROWS = 4;
  const ALIEN_DX = 74;
  const ALIEN_DY = 46;
  const SHIP_MIN_Y = H * 0.34;
  const SHIP_MAX_Y = H - 22;

  // ── Sprites desde mapas de píxeles ──────────────────────────────
  function makeSprite(w, h, drawFn) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    drawFn(g);
    return c;
  }

  function pixelSprite(rows, palette) {
    const h = rows.length, w = rows[0].length;
    return makeSprite(w, h, (g) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const ch = rows[y][x];
          if (ch !== '.') { g.fillStyle = palette[ch]; g.fillRect(x, y, 1, 1); }
        }
      }
    });
  }

  const sprites = {};

  function buildSprites() {
    sprites.squidA = pixelSprite([
      '..X...X..',
      '...X.X...',
      '..XXXXX..',
      '.XX.X.XX.',
      'XXXXXXXXX',
      'X.X...X.X',
      'X.......X',
      '.X.....X.',
    ], { X: '#05f1ff' });
    sprites.squidB = pixelSprite([
      '..X...X..',
      'X..X.X..X',
      'X.XXXXX.X',
      'XXX.X.XXX',
      'XXXXXXXXX',
      '.X.....X.',
      'X..X.X..X',
      '..X...X..',
    ], { X: '#05f1ff' });
    sprites.crabA = pixelSprite([
      '..X....X..',
      '...X..X...',
      '..XXXXXX..',
      '.XXX..XXX.',
      'XXXXXXXXXX',
      'X.XXXXXX.X',
      'X.X....X.X',
      '...XX.XX..',
    ], { X: '#ff2bd6' });
    sprites.crabB = pixelSprite([
      '..X....X..',
      'X..X..X..X',
      'X.XXXXXX.X',
      'XXX.XX.XXX',
      'XXXXXXXXXX',
      '.XXXXXXXX.',
      '.X......X.',
      'X........X',
    ], { X: '#ff2bd6' });
    sprites.octoA = pixelSprite([
      '....XX....',
      '.XXXXXXXX.',
      'XXXXXXXXXX',
      'XXX.XX.XXX',
      'XXXXXXXXXX',
      '..X....X..',
      '.X.X..X.X.',
      'X..X..X..X',
    ], { X: '#ffe600' });
    sprites.octoB = pixelSprite([
      '....XX....',
      '.XXXXXXXX.',
      'XXXXXXXXXX',
      'XXX.XX.XXX',
      'XXXXXXXXXX',
      '.X..XX..X.',
      'X.X....X.X',
      '..X....X..',
    ], { X: '#ffe600' });
    sprites.ship = pixelSprite([
      '.....XX.....',
      '.....XX.....',
      '....XXXX....',
      '....XXXX....',
      '.XXXXXXXXXX.',
      'XXXXXXXXXXXX',
      'XXXXXXXXXXXX',
      'X.XXXXXXXX.X',
    ], { X: '#39ff14' });
    sprites.ufo = pixelSprite([
      '....XXXX....',
      '..XXXXXXXX..',
      '.XXXXXXXXXX.',
      'XX.XX.XX.XX.',
      'XXXXXXXXXXXX',
      '..XXX..XXX..',
    ], { X: '#ff3131' });
  }

  // ── Assets de la nave (pack "Void MainShip" de Foozle, licencia CC0) ──
  // Casco con 4 estados de daño + motor animado + escudo + proyectil.
  // Si algún archivo no carga, el juego usa los sprites pixel de respaldo.
  const shipArt = {
    ready: false,
    hullFull: null, hullSlight: null, hullVery: null, hullDamaged: null,
    engine: [],   // cuadros de 48x48
    shield: [],   // cuadros de 64x64
    bullet: [],   // cuadros de 32x32
  };

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function sliceFrames(img, fw, fh) {
    if (!img || !img.width) return [];
    const cols = Math.max(1, Math.floor(img.width / fw));
    const rows = Math.max(1, Math.floor(img.height / fh));
    const frames = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cv = document.createElement('canvas');
        cv.width = fw;
        cv.height = fh;
        const g = cv.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.drawImage(img, c * fw, r * fh, fw, fh, 0, 0, fw, fh);
        frames.push(cv);
      }
    }
    return frames;
  }

  async function loadShipArt() {
    const base = '/assets/space-nose/';
    try {
      const [full, slight, very, damaged, engineImg, shieldImg, bulletImg] = await Promise.all([
        loadImage(base + 'hull-full.png'),
        loadImage(base + 'hull-slight.png'),
        loadImage(base + 'hull-very.png'),
        loadImage(base + 'hull-damaged.png'),
        loadImage(base + 'engine-powering.png'),
        loadImage(base + 'shield-invincible.png'),
        loadImage(base + 'bullet-cannon.png'),
      ]);
      if (!full || !slight || !very || !damaged) return; // sin cascos, seguimos con el respaldo
      shipArt.hullFull = full;
      shipArt.hullSlight = slight;
      shipArt.hullVery = very;
      shipArt.hullDamaged = damaged;
      shipArt.engine = sliceFrames(engineImg, 48, 48);
      shipArt.shield = sliceFrames(shieldImg, 64, 64);
      shipArt.bullet = sliceFrames(bulletImg, 32, 32);
      shipArt.ready = true;
    } catch (_) {
      shipArt.ready = false;
    }
  }

  // ── Arte de las naves invasoras (pack 32x32, 3 cuadros por nave) ──
  // Fila 0: torre blanca (élite) · Fila 1: antenas blanca · Fila 2: dardo naranja · Fila 3: cúpula naranja
  const invaderArt = { ready: false, rows: [[], [], [], []] };
  const INVADER_FILES = [
    ['invader-tower-white-0.png', 'invader-tower-white-1.png', 'invader-tower-white-2.png'],
    ['invader-antenna-white-0.png', 'invader-antenna-white-1.png', 'invader-antenna-white-2.png'],
    ['invader-dart-orange-0.png', 'invader-dart-orange-1.png', 'invader-dart-orange-2.png'],
    ['invader-dome-orange-0.png', 'invader-dome-orange-1.png', 'invader-dome-orange-2.png'],
  ];

  async function loadInvaderArt() {
    const base = '/assets/space-nose/invaders/';
    try {
      const rows = await Promise.all(INVADER_FILES.map((names) =>
        Promise.all(names.map((n) => loadImage(base + n)))
      ));
      invaderArt.rows = rows.map((frames) => frames.filter((f) => f));
      invaderArt.ready = invaderArt.rows.every((frames) => frames.length > 0);
    } catch (_) {
      invaderArt.ready = false;
    }
  }

  const ALIEN_TYPES = [
    { a: 'squidA', b: 'squidB', points: 30, w: 36, h: 36 },
    { a: 'crabA',  b: 'crabB',  points: 20, w: 40, h: 36 },
    { a: 'crabA',  b: 'crabB',  points: 20, w: 38, h: 36 },
    { a: 'octoA',  b: 'octoB',  points: 10, w: 40, h: 34 },
  ];

  // ── Estado ──────────────────────────────────────────────────────
  let canvas = null, ctx = null;
  let raf = null;
  let running = false, paused = false, over = false;

  let score = 0, hiScore = 0, lives = 3, level = 1, kills = 0;
  let playerX = W / 2, playerY = H * 0.68;
  let shipTargetX = W / 2, shipTargetY = H * 0.68;
  let invulnT = 0;
  let alienDir = 1;
  let alienOriginX = 90;
  let alienOriginY = 92;
  let aliens = [];
  let playerBullets = [];
  let enemyBullets = [];
  let particles = [];
  let texts = [];
  let rings = [];           // ondas de choque expansivas
  let stars = [];
  let bunkers = [];
  let ufo = null;
  let ufoTimer = 14;
  let enemyFireTimer = 1.4;
  let animClock = 0;
  let shakeT = 0, flashT = 0;
  let lastTime = 0;
  let endTimer = null;
  let onGameOver = null;
  let onLevelUp = null;
  let hintT = 0;
  let fireCooldown = 0;
  let lastShotT = -9;
  let marchStep = 0;
  let marchTimer = 0;

  const FIRE_COOLDOWN = 0.22;

  // ── Cara (MediaPipe Face Landmarker): control con la nariz ──────
  const NOSE_TIP = 1;

  let mode = 'play';        // 'calibrate' | 'play'
  let faceLostT = 0;
  let noseSmooth = null;    // suavizado temporal de la nariz

  // Calibración: 6 objetivos en ruta (laterales y verticales); se mide el
  // rango real de la nariz y se mapea la nave a la comodidad del jugador.
  const CALIB_POINTS = [
    [0.50, 0.55],
    [0.18, 0.55],
    [0.82, 0.55],
    [0.50, 0.32],
    [0.50, 0.72],
    [0.50, 0.50],
  ];
  const CALIB_DWELL = 0.40;
  const CALIB_RADIUS = 54;
  let calibIndex = 0;
  let calibDwell = 0;
  let calibPulse = 0;
  let calibFlash = 0;
  let noseHolding = false;  // la nariz está dentro del círculo válido
  let noseRange = { minX: 0.28, maxX: 0.72, minY: 0.38, maxY: 0.68 };

  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const $ = (sel) => document.querySelector(sel);

  /** Nariz espejada normalizada (0..1) o null si no hay cara. */
  function currentNose() {
    if (!window.CameraSys) return null;
    const lm = CameraSys.detectFace();
    if (!lm || !lm[NOSE_TIP]) return null;
    return { x: 1 - lm[NOSE_TIP].x, y: lm[NOSE_TIP].y };
  }

  /**
   * Disparo automático: el cañón dispara solo cada FIRE_COOLDOWN segundos.
   * Incluye fogonazo en la punta y chispas para mayor impacto visual.
   */
  function maybeAutoFire(dt) {
    if (over || mode !== 'play') return;
    fireCooldown -= dt;
    if (fireCooldown > 0) return;
    fireCooldown = FIRE_COOLDOWN;
    lastShotT = animClock;
    playerBullets.push({ x: playerX, y: playerY - 18, vy: -740 });
    if (window.AudioSys) AudioSys.sfx.missile();
    // Fogonazo: 4 chispas hacia arriba
    for (let i = 0; i < 4; i++) {
      particles.push({
        x: playerX + rand(-3, 3),
        y: playerY - 20,
        vx: rand(-55, 55),
        vy: rand(-260, -120),
        size: [2, 3, 4][(Math.random() * 3) | 0],
        color: i < 2 ? '#ffe600' : '#ffffff',
        life: rand(0.12, 0.25),
        maxLife: 0.25,
      });
    }
  }

  /** Onda de choque expansiva para explosiones. */
  function spawnRing(x, y, color, maxR) {
    rings.push({ x, y, r: 10, vr: 520, life: 0.6, maxLife: 0.6, color: color || '#ffe600', maxR: maxR || 130 });
  }

  // ── HUD ─────────────────────────────────────────────────────────
  function popEl(el) {
    if (!el) return;
    el.classList.remove('hud-pop');
    void el.offsetWidth; // reinicia la animación
    el.classList.add('hud-pop');
  }

  function updateHud() {
    const s = $('#space-hud-score'), hi = $('#space-hud-hi'), l = $('#space-hud-level');
    if (s && s.textContent !== String(score)) { s.textContent = score; popEl(s); }
    if (hi) hi.textContent = Math.max(hiScore, score);
    if (l && l.textContent !== String(level)) { l.textContent = level; popEl(l); }
  }

  function updateLivesHud() {
    const box = $('#space-hud-lives');
    if (!box) return;
    let html = '';
    for (let i = 0; i < 3; i++) {
      const on = i < lives;
      html += `<svg class="life-icon" viewBox="0 0 16 12" aria-hidden="true"><path fill="${on ? '#39ff14' : '#3a3a4e'}" d="M7 0h2v3h3l4 5v2h-2v2h-2v-2H4v2H2V8H0V5l4-5h3z"/></svg>`;
    }
    box.innerHTML = html;
  }

  function showBanner(text, color) {
    const banner = $('#space-banner');
    if (!banner) return;
    banner.textContent = text;
    banner.style.color = color || '#ffe600';
    banner.classList.remove('hidden');
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(() => banner.classList.add('hidden'), 1600);
  }

  // ── Defensas: edificios de fábrica que las naves protegen ───────
  // Se mantiene el modelo de destrucción por celdas del clásico:
  // cada impacto agrieta (hp 1) y luego destruye (hp 0) las celdas.
  const defenseArt = { ready: false, furnace: [], tank: null, reactor: null, processor: null };

  async function loadDefenseArt() {
    const base = '/assets/space-nose/defense/';
    try {
      const [furnaceImg, tankImg, reactorImg, processorImg] = await Promise.all([
        loadImage(base + 'defense-furnace.png'),
        loadImage(base + 'defense-tank.png'),
        loadImage(base + 'defense-reactor.png'),
        loadImage(base + 'defense-processor.png'),
      ]);
      if (!furnaceImg || !tankImg || !reactorImg || !processorImg) return;
      defenseArt.furnace = sliceFrames(furnaceImg, 64, 64); // 7 cuadros (horno encendido)
      defenseArt.tank = tankImg;
      defenseArt.reactor = reactorImg;
      defenseArt.processor = processorImg;
      defenseArt.ready = defenseArt.furnace.length > 0;
    } catch (_) {
      defenseArt.ready = false;
    }
  }

  const DEFENSE_PLAN = [
    { art: 'furnace',   drawW: 64,  drawH: 64 },
    { art: 'tank',      drawW: 104, drawH: 99 },
    { art: 'reactor',   drawW: 96,  drawH: 116 },
    { art: 'processor', drawW: 128, drawH: 128 },
  ];

  // Respaldo clásico por bloques (si los PNG no cargan)
  const BUNKER_COLS = 9, BUNKER_ROWS = 6, CELL = 8;

  function buildBunkers() {
    bunkers = [];
    const spacing = W / 5;

    if (defenseArt.ready) {
      for (let i = 0; i < 4; i++) {
        const plan = DEFENSE_PLAN[i];
        const cx = spacing * (i + 1);
        const w = plan.drawW, h = plan.drawH;
        const cols = Math.max(1, Math.round(w / 8));
        const rows = Math.max(1, Math.round(h / 8));
        const grid = Array.from({ length: rows }, () => Array(cols).fill(2));
        const maxHp = rows * cols * 2; // cada celda aguanta 2 impactos
        const cache = document.createElement('canvas');
        cache.width = w;
        cache.height = h;
        bunkers.push({
          kind: 'sprite', artKey: plan.art, animated: plan.art === 'furnace',
          x: cx - w / 2, y: DEFENSE_BOTTOM - h, w, h,
          cols, rows, cellW: w / cols, cellH: h / rows,
          grid, flash: 0, dirty: true, frameIdx: -1, cache,
          hp: maxHp, maxHp, hpShown: maxHp,
        });
      }
      return;
    }

    // Respaldo: búnkeres por bloques verdes
    for (let i = 0; i < 4; i++) {
      const cx = spacing * (i + 1);
      const grid = [];
      for (let r = 0; r < BUNKER_ROWS; r++) {
        const row = [];
        for (let c = 0; c < BUNKER_COLS; c++) {
          const isArchTop = r === 0 && (c === 0 || c === BUNKER_COLS - 1);
          const isNotch = r >= BUNKER_ROWS - 2 && (c === 4);
          row.push(isArchTop || isNotch ? 0 : 2);
        }
        grid.push(row);
      }
      const maxHp = grid.flat().reduce((a, v) => a + v, 0);
      bunkers.push({
        kind: 'blocks',
        x: cx - (BUNKER_COLS * CELL) / 2, y: DEFENSE_BOTTOM - BUNKER_ROWS * CELL, w: BUNKER_COLS * CELL, h: BUNKER_ROWS * CELL,
        cols: BUNKER_COLS, rows: BUNKER_ROWS, cellW: CELL, cellH: CELL,
        grid, flash: 0,
        hp: maxHp, maxHp, hpShown: maxHp,
      });
    }
  }

  function bunkerHit(bunker, px, py, radiusCells) {
    const localX = px - bunker.x, localY = py - bunker.y;
    if (localX < 0 || localY < 0 || localX >= bunker.w || localY >= bunker.h) return false;
    const cc = Math.floor(localX / bunker.cellW), rr = Math.floor(localY / bunker.cellH);
    if (rr < 0 || rr >= bunker.rows || cc < 0 || cc >= bunker.cols) return false;
    let hit = false;
    for (let r = Math.max(0, rr - radiusCells); r <= Math.min(bunker.rows - 1, rr + radiusCells); r++) {
      for (let c = Math.max(0, cc - radiusCells); c <= Math.min(bunker.cols - 1, cc + radiusCells); c++) {
        if (bunker.grid[r][c] > 0) {
          const dc = c - cc, dr = r - rr;
          if (dc * dc + dr * dr <= radiusCells * radiusCells + 0.5) {
            bunker.grid[r][c] -= 1;
            bunker.hp = Math.max(0, bunker.hp - 1);
            hit = true;
          }
        }
      }
    }
    if (hit) {
      bunker.flash = 0.22;   // destello de impacto
      bunker.dirty = true;   // marcar caché para redibujar
    }
    return hit;
  }

  // ── Oleada de invasores ─────────────────────────────────────────
  function spawnWave() {
    aliens = [];
    alienDir = 1;
    alienOriginX = 96;
    alienOriginY = 96;
    for (let row = 0; row < ALIEN_ROWS; row++) {
      for (let col = 0; col < ALIEN_COLS; col++) {
        aliens.push({ row, col, type: ALIEN_TYPES[row], alive: true, wobble: Math.random() * Math.PI * 2 });
      }
    }
  }

  function alienPos(a) {
    // Vaivén vertical suave tipo Space Invaders
    const bob = Math.sin(animClock * 2.1 + a.wobble) * 3;
    return { x: alienOriginX + a.col * ALIEN_DX, y: alienOriginY + a.row * ALIEN_DY + bob };
  }

  function aliensAlive() { return aliens.filter((a) => a.alive); }

  function formationSpeed() {
    const total = ALIEN_COLS * ALIEN_ROWS;
    const alive = aliensAlive().length;
    const killedRatio = 1 - alive / total;
    return (26 + level * 7) * (1 + killedRatio * 2.6);
  }

  function lowestAlienInColumn(col) {
    let best = null;
    for (const a of aliens) {
      if (a.alive && a.col === col && (!best || a.row > best.row)) best = a;
    }
    return best;
  }

  // ── Disparo enemigo ─────────────────────────────────────────────
  function maybeEnemyFire(dt) {
    enemyFireTimer -= dt;
    if (enemyFireTimer > 0) return;
    enemyFireTimer = Math.max(0.42, 1.15 - level * 0.09) * rand(0.6, 1.4);
    if (enemyBullets.length >= 4) return;
    const cols = [];
    for (let c = 0; c < ALIEN_COLS; c++) if (lowestAlienInColumn(c)) cols.push(c);
    if (!cols.length) return;
    const shooter = lowestAlienInColumn(cols[(Math.random() * cols.length) | 0]);
    const p = alienPos(shooter);
    enemyBullets.push({ x: p.x, y: p.y + 16, vy: 290 + level * 28, wobble: Math.random() * Math.PI * 2 });
  }

  // ── OVNI ────────────────────────────────────────────────────────
  function maybeSpawnUfo(dt) {
    if (ufo) return;
    ufoTimer -= dt;
    if (ufoTimer > 0) return;
    ufoTimer = rand(16, 26);
    const fromLeft = Math.random() < 0.5;
    ufo = { x: fromLeft ? -60 : W + 60, y: 52, vx: fromLeft ? 165 : -165 };
    if (window.AudioSys) AudioSys.sfx.ufo();
  }

  // ── Explosiones / textos ────────────────────────────────────────
  function spawnExplosion(x, y, colors, n) {
    for (let i = 0; i < (n || 26); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(60, 380);
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: [2, 3, 4, 6][(Math.random() * 4) | 0],
        color: colors[(Math.random() * colors.length) | 0],
        life: rand(0.4, 0.9),
        maxLife: 0.9,
      });
    }
  }

  function addText(x, y, text, color, size) {
    texts.push({ x, y, text, color: color || '#ffe600', size: size || 20, vy: -80, life: 1.0 });
  }

  // ── Daño al jugador ─────────────────────────────────────────────
  function hitPlayer() {
    if (invulnT > 0 || over) return;
    lives -= 1;
    shakeT = 0.5;
    flashT = 0.4;
    spawnExplosion(playerX, playerY, ['#39ff14', '#05f1ff', '#ffe600', '#f5f3ff'], 36);
    spawnRing(playerX, playerY, '#39ff14', 150);
    if (window.AudioSys) { AudioSys.sfx.bomb(); AudioSys.sfx.lifeLost(); }
    updateLivesHud();
    updateHud();
    if (lives <= 0) {
      finishGame();
    } else {
      invulnT = 2.2;
    }
  }

  function breachReset() {
    lives -= 1;
    shakeT = 0.6;
    flashT = 0.5;
    if (window.AudioSys) { AudioSys.sfx.bomb(); AudioSys.sfx.lifeLost(); }
    spawnExplosion(W / 2, H - 60, ['#ff3131', '#ff9f1c', '#ffe600'], 40);
    spawnRing(W / 2, H - 60, '#ff9f1c', 170);
    updateLivesHud();
    updateHud();
    if (lives <= 0) { finishGame(); return; }
    spawnWave();
    showBanner('¡INVASIÓN DETENIDA… POR AHORA!', '#ff9f1c');
    invulnT = Math.max(invulnT, 2.0);
  }

  // ── Fin de partida ──────────────────────────────────────────────
  function finishGame() {
    if (over) return;
    over = true;
    if (window.AudioSys) AudioSys.sfx.gameOver();
    const stats = { game: 'space-nose', score, level, kills, waves: level };
    clearTimeout(endTimer);
    endTimer = setTimeout(() => {
      if (typeof onGameOver === 'function') onGameOver(stats);
    }, 950);
  }

  function waveCleared() {
    const bonus = 100 * level;
    score += bonus;
    level += 1;
    showBanner(`¡OLEADA SUPERADA!  +${bonus}`, '#39ff14');
    if (window.AudioSys) AudioSys.sfx.levelUp();
    if (typeof onLevelUp === 'function') onLevelUp({ game: 'space-nose', level, score });
    spawnWave();
    updateHud();
  }

  // ── Calibración (obligatoria antes de cada partida) ─────────────
  function resetCalibration() {
    mode = 'calibrate';
    calibIndex = 0;
    calibDwell = 0;
    calibPulse = 0;
    calibFlash = 0;
    faceLostT = 0;
    noseRange = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    fireCooldown = 0;
    noseSmooth = null;
  }

  function calibTarget() {
    const [fx, fy] = CALIB_POINTS[Math.min(calibIndex, CALIB_POINTS.length - 1)];
    return { x: fx * W, y: fy * H };
  }

  function spawnCalibBurst(x, y) {
    const sizes = [3, 4, 5, 6];
    const colors = ['#39ff14', '#05f1ff', '#ffe600', '#ffffff'];
    for (let i = 0; i < 22; i++) {
      const a = (Math.PI * 2 * i) / 22;
      particles.push({
        x, y,
        vx: Math.cos(a) * 230,
        vy: Math.sin(a) * 230,
        size: sizes[(Math.random() * sizes.length) | 0],
        color: colors[(Math.random() * colors.length) | 0],
        life: rand(0.4, 0.8),
        maxLife: 0.8,
      });
    }
  }

  function trackNoseRange(nose) {
    noseRange.minX = Math.min(noseRange.minX, nose.x);
    noseRange.maxX = Math.max(noseRange.maxX, nose.x);
    noseRange.minY = Math.min(noseRange.minY, nose.y);
    noseRange.maxY = Math.max(noseRange.maxY, nose.y);
  }

  function finalizeRange() {
    let { minX, maxX, minY, maxY } = noseRange;
    if (!Number.isFinite(minX) || maxX - minX < 0.16) { minX = 0.26; maxX = 0.74; }
    if (!Number.isFinite(minY) || maxY - minY < 0.10) { minY = 0.36; maxY = 0.70; }
    const padX = (maxX - minX) * 0.08 + 0.02;
    const padY = (maxY - minY) * 0.08 + 0.02;
    noseRange = { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }

  function noseToShip(nose) {
    const { minX, maxX, minY, maxY } = noseRange;
    const nx = clamp((nose.x - minX) / (maxX - minX), 0, 1);
    const ny = clamp((nose.y - minY) / (maxY - minY), 0, 1);
    return { x: 30 + nx * (W - 60), y: SHIP_MIN_Y + ny * (SHIP_MAX_Y - SHIP_MIN_Y) };
  }

  function updateCalibration(dt, nose) {
    calibPulse += dt;
    calibFlash = Math.max(0, calibFlash - dt);
    faceLostT = nose ? 0 : faceLostT + dt;

    if (!nose) {
      // Sin cara: se congela el progreso y el temporizador de agarre
      noseHolding = false;
      calibDwell = 0;
      return;
    }

    trackNoseRange(nose);
    const target = calibTarget();
    // La nariz se compara en el mismo espacio que los objetivos (fracción * tamaño)
    const nosePx = { x: nose.x * W, y: nose.y * H };
    const dist = Math.hypot(nosePx.x - target.x, nosePx.y - target.y);
    const isClose = dist < CALIB_RADIUS;
    if (isClose && !noseHolding && !over) {
      showBanner('MANTENÉ AHÍ…', '#05f1ff');
    }
    noseHolding = isClose;

    if (isClose) {
      calibDwell += dt;
      if (calibDwell >= CALIB_DWELL) {
        trackNoseRange(nose);
        spawnCalibBurst(target.x, target.y);
        spawnRing(target.x, target.y, '#05f1ff', 90);
        if (window.AudioSys) AudioSys.sfx.coin();
        calibIndex += 1;
        calibDwell = 0;
        noseHolding = false;
        calibFlash = 0.35;
        if (calibIndex >= CALIB_POINTS.length) {
          finalizeRange();
          mode = 'play';
          hintT = 9;
          showBanner('¡A VOLAR!', '#39ff14');
          if (window.AudioSys) AudioSys.sfx.levelUp();
        }
      }
    } else {
      calibDwell = Math.max(0, calibDwell - dt * 3.0);
    }
  }

  // ── FX compartidos ──────────────────────────────────────────────
  function updateFx(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= (1 - 1.6 * dt);
      p.vy *= (1 - 1.6 * dt);
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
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
  }

  // ── Update principal ─────────────────────────────────────────────
  let lastNose = null;

  function update(dt, nose) {
    animClock += dt;
    invulnT = Math.max(0, invulnT - dt);
    shakeT = Math.max(0, shakeT - dt);
    flashT = Math.max(0, flashT - dt);
    hintT = Math.max(0, hintT - dt);
    for (const bk of bunkers) {
      bk.flash = Math.max(0, bk.flash - dt);
      // La barra "fantasma" baja suavemente tras el daño
      if (bk.hpShown > bk.hp) bk.hpShown += (bk.hp - bk.hpShown) * Math.min(1, dt * 5);
      else bk.hpShown = bk.hp;
    }

    if (mode === 'calibrate') {
      faceLostT = nose ? 0 : faceLostT + dt;
      updateCalibration(dt, nose);
      updateFx(dt);
      return;
    }

    faceLostT = nose ? 0 : faceLostT + dt;

    if (!over) {
      if (nose) {
        noseSmooth = noseSmooth || { x: nose.x, y: nose.y };
        noseSmooth.x += (nose.x - noseSmooth.x) * Math.min(1, dt * 10);
        noseSmooth.y += (nose.y - noseSmooth.y) * Math.min(1, dt * 10);
        const ship = noseToShip(noseSmooth);
        shipTargetX = ship.x;
        shipTargetY = ship.y;
      }
      playerX += (shipTargetX - playerX) * Math.min(1, dt * 12);
      playerY += (shipTargetY - playerY) * Math.min(1, dt * 12);
      playerX = clamp(playerX, 30, W - 30);
      playerY = clamp(playerY, SHIP_MIN_Y, SHIP_MAX_Y);

      // Cañón automático
      maybeAutoFire(dt);

      // Propulsión: chorro de partículas traseras
      if (Math.random() < 0.85) {
        particles.push({
          x: playerX + rand(-5, 5),
          y: playerY + 20,
          vx: rand(-35, 35),
          vy: rand(130, 240),
          size: [2, 3, 4][(Math.random() * 3) | 0],
          color: Math.random() < 0.5 ? '#ff9f1c' : '#ffe600',
          life: rand(0.2, 0.42),
          maxLife: 0.42,
        });
      }

      // Compás de marcha de los invasores (acelera al morir)
      const aliveCount = aliensAlive().length;
      if (aliveCount > 0) {
        marchTimer -= dt;
        if (marchTimer <= 0) {
          marchTimer = 0.34 + 0.55 * (aliveCount / (ALIEN_COLS * ALIEN_ROWS));
          marchStep = (marchStep + 1) % 4;
          if (window.AudioSys) AudioSys.sfx.march(marchStep);
        }
      }

      // Formación de invasores
      const alive = aliensAlive();
      if (alive.length) {
        const speed = formationSpeed();
        alienOriginX += alienDir * speed * dt;
        let minX = Infinity, maxX = -Infinity, maxBottom = 0;
        for (const a of alive) {
          const p = alienPos(a);
          minX = Math.min(minX, p.x - a.type.w / 2);
          maxX = Math.max(maxX, p.x + a.type.w / 2);
          maxBottom = Math.max(maxBottom, p.y + a.type.h / 2);
        }
        if (alienDir > 0 && maxX >= W - 18) { alienDir = -1; alienOriginY += 22; }
        else if (alienDir < 0 && minX <= 18) { alienDir = 1; alienOriginY += 22; }
        if (maxBottom >= BREACH_Y) breachReset();
      } else {
        waveCleared();
      }

      maybeEnemyFire(dt);
      maybeSpawnUfo(dt);
    }

    // OVNI
    if (ufo) {
      ufo.x += ufo.vx * dt;
      if ((ufo.vx > 0 && ufo.x > W + 70) || (ufo.vx < 0 && ufo.x < -70)) ufo = null;
    }

    // Misiles del jugador
    for (let i = playerBullets.length - 1; i >= 0; i--) {
      const b = playerBullets[i];
      b.y += b.vy * dt;
      let consumed = b.y < -14;

      // ¿Golpea OVNI?
      if (!consumed && ufo && Math.abs(b.x - ufo.x) < 34 && Math.abs(b.y - ufo.y) < 12) {
        const bonus = [100, 150, 300][(Math.random() * 3) | 0];
        score += bonus;
        addText(ufo.x, ufo.y, `+${bonus}`, '#ff3131', 22);
        spawnExplosion(ufo.x, ufo.y, ['#ff3131', '#ffe600', '#f5f3ff'], 24);
        spawnRing(ufo.x, ufo.y, '#ff3131', 120);
        if (window.AudioSys) AudioSys.sfx.hit();
        ufo = null;
        consumed = true;
        updateHud();
      }

      // ¿Golpea invasor?
      if (!consumed) {
        for (const a of aliens) {
          if (!a.alive) continue;
          const p = alienPos(a);
          if (Math.abs(b.x - p.x) < a.type.w / 2 + 2 && Math.abs(b.y - p.y) < a.type.h / 2 + 2) {
            a.alive = false;
            kills += 1;
            score += a.type.points;
            addText(p.x, p.y, `+${a.type.points}`, '#05f1ff', 16);
            spawnExplosion(p.x, p.y, ['#f5f3ff', a.row < 1 ? '#05f1ff' : (a.row < 3 ? '#ff2bd6' : '#ffe600'), '#8a8a9e'], 18);
            spawnRing(p.x, p.y, a.row < 1 ? '#05f1ff' : (a.row < 3 ? '#ff2bd6' : '#ffe600'), 64);
            if (window.AudioSys) AudioSys.sfx.hit();
            consumed = true;
            updateHud();
            break;
          }
        }
      }

      // ¿Golpea búnker?
      if (!consumed) {
        for (const bk of bunkers) {
          if (bunkerHit(bk, b.x, b.y, 1)) {
            if (window.AudioSys) AudioSys.sfx.bunkerHit();
            consumed = true;
            break;
          }
        }
      }

      if (consumed) playerBullets.splice(i, 1);
    }

    // Balas enemigas
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.y += b.vy * dt;
      b.wobble += dt * 6;
      let consumed = b.y > H + 12;

      if (!consumed) {
        for (const bk of bunkers) {
          if (bunkerHit(bk, b.x, b.y, 1)) {
            if (window.AudioSys) AudioSys.sfx.bunkerHit();
            consumed = true;
            break;
          }
        }
      }
      if (!consumed && invulnT <= 0) {
        if (Math.abs(b.x - playerX) < 30 && Math.abs(b.y - playerY) < 16) {
          hitPlayer();
          consumed = true;
        }
      }
      if (consumed) enemyBullets.splice(i, 1);
    }

    // Estrellas de fondo
    for (const s of stars) {
      s.y += s.speed * dt;
      if (s.y > H) { s.y = -2; s.x = Math.random() * W; }
    }

    updateFx(dt);
  }

  // ── Render ──────────────────────────────────────────────────────
  /** Redibuja la caché de daño de un edificio (solo cuando algo cambió). */
  function redrawDefenseCache(bk) {
    const g = bk.cache.getContext('2d');
    g.clearRect(0, 0, bk.w, bk.h);
    g.imageSmoothingEnabled = false;
    const src = bk.animated
      ? defenseArt.furnace[Math.max(0, bk.frameIdx) % defenseArt.furnace.length]
      : (defenseArt[bk.artKey] || null);
    if (!src) return;
    g.drawImage(src, 0, 0, bk.w, bk.h);
    // Celdas agrietadas: oscurecer
    g.fillStyle = 'rgba(8, 6, 18, 0.4)';
    for (let r = 0; r < bk.rows; r++) {
      for (let c = 0; c < bk.cols; c++) {
        if (bk.grid[r][c] === 1) g.fillRect(c * bk.cellW, r * bk.cellH, bk.cellW + 0.5, bk.cellH + 0.5);
      }
    }
    // Celdas destruidas: borrar el edificio ahí (agujeros de verdad)
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    for (let r = 0; r < bk.rows; r++) {
      for (let c = 0; c < bk.cols; c++) {
        if (bk.grid[r][c] <= 0) g.fillRect(c * bk.cellW, r * bk.cellH, bk.cellW + 0.5, bk.cellH + 0.5);
      }
    }
    g.globalCompositeOperation = 'source-over';
    bk.dirty = false;
  }

  function drawBunkers() {
    for (const bk of bunkers) {
      const flashing = bk.flash > 0;

      if (bk.kind === 'sprite') {
        // Edificios de fábrica (horno animado + tanque + reactor + refinería)
        if (bk.animated) {
          const fi = Math.floor(animClock * 6) % defenseArt.furnace.length;
          if (fi !== bk.frameIdx) { bk.frameIdx = fi; bk.dirty = true; }
        }
        if (bk.dirty) redrawDefenseCache(bk);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bk.cache, bk.x, bk.y);
      } else {
        // Respaldo clásico por bloques
        for (let r = 0; r < bk.rows; r++) {
          for (let c = 0; c < bk.cols; c++) {
            const hp = bk.grid[r][c];
            if (hp <= 0) continue;
            ctx.fillStyle = flashing
              ? (Math.floor(animClock * 24) % 2 === 0 ? '#ffffff' : '#39ff14')
              : (hp === 2 ? '#39ff14' : '#1f8a0a');
            ctx.fillRect(bk.x + c * bk.cellW, bk.y + r * bk.cellH, bk.cellW - 1, bk.cellH - 1);
          }
        }
      }

      if (flashing) {
        ctx.globalAlpha = bk.flash * 1.4;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bk.x - 2, bk.y - 2, bk.w + 4, bk.h + 4);
        ctx.globalAlpha = 1;
      }

      if (bk.hp > 0) drawDefenseHpBar(bk);
    }
  }

  /** Barra de vida con porcentaje sobre cada edificio defendido. */
  function drawDefenseHpBar(bk) {
    const pct = Math.max(0, Math.min(1, bk.hp / bk.maxHp));
    const shown = Math.max(pct, Math.min(1, bk.hpShown / bk.maxHp));
    const w = Math.max(60, Math.min(bk.w, 104));
    const h = 11;
    const x = bk.x + (bk.w - w) / 2;
    const y = bk.y - 18;

    // Marco
    ctx.fillStyle = '#05051a';
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.strokeStyle = pct > 0.6 ? '#39ff14' : (pct > 0.3 ? '#ffe600' : '#ff3131');
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);

    // Fantasma rojo del daño reciente (baja suave)
    if (shown > pct) {
      ctx.fillStyle = 'rgba(255, 49, 49, 0.55)';
      ctx.fillRect(x, y, w * shown, h);
    }
    // Relleno actual: verde → amarillo → rojo
    ctx.fillStyle = pct > 0.6 ? '#39ff14' : (pct > 0.3 ? '#ffe600' : '#ff3131');
    ctx.fillRect(x, y, w * pct, h);
    // Brillo superior del relleno
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(x, y, w * pct, 3);

    // Porcentaje
    const label = Math.round(pct * 100) + '%';
    ctx.font = "15px 'VT323', monospace";
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#05051a';
    ctx.strokeText(label, x + w / 2, y + 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x + w / 2, y + 10);
  }

  function drawWorldBackground() {
    ctx.fillStyle = '#05051a';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    for (const s of stars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.globalAlpha = 1;
    // Planeta lejano con anillo
    ctx.fillStyle = '#1a1a40';
    ctx.beginPath(); ctx.arc(W - 120, 88, 44, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b537f5'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(W - 120, 88, 66, 12, -0.3, 0, Math.PI * 2); ctx.stroke();
    drawBunkers();
  }

  function drawRings() {
    for (const r of rings) {
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 5 * (r.life / r.maxLife) + 1;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  function drawParticlesAndTexts() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    drawRings();
    for (const t of texts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
      ctx.font = `${t.size}px 'Press Start 2P', monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#05051a';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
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

  function drawNoseMarker(nose) {
    const px = nose.x * W, py = nose.y * H;
    ctx.save();
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - 21, py); ctx.lineTo(px - 13, py);
    ctx.moveTo(px + 13, py); ctx.lineTo(px + 21, py);
    ctx.moveTo(px, py - 21); ctx.lineTo(px, py - 13);
    ctx.moveTo(px, py + 13); ctx.lineTo(px, py + 21);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 2, py - 2, 4, 4);
    ctx.restore();
  }

  /** Flecha luminosa que apunta desde el objetivo actual hacia el siguiente. */
  function drawCalibArrow(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 60) return;
    const ux = dx / len, uy = dy / len;
    const start = 62;
    const end = len - 62;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 230, 0, 0.3)';
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -calibPulse * 60;
    ctx.beginPath();
    ctx.moveTo(from.x + ux * start, from.y + uy * start);
    ctx.lineTo(from.x + ux * (end - 16), from.y + uy * (end - 16));
    ctx.stroke();
    ctx.setLineDash([]);
    const hx = from.x + ux * end, hy = from.y + uy * end;
    const ang = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(255, 230, 0, 0.8)';
    ctx.beginPath();
    ctx.moveTo(hx + Math.cos(ang) * 14, hy + Math.sin(ang) * 14);
    ctx.lineTo(hx + Math.cos(ang + 2.6) * 11, hy + Math.sin(ang + 2.6) * 11);
    ctx.lineTo(hx + Math.cos(ang - 2.6) * 11, hy + Math.sin(ang - 2.6) * 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCalibration() {
    ctx.save();
    // Panel superior
    roundRect(W / 2 - 400, 16, 800, 112, 6);
    ctx.fillStyle = 'rgba(5, 5, 26, 0.85)';
    ctx.fill();
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe600';
    ctx.font = "22px 'Press Start 2P', monospace";
    ctx.fillText('CALIBRACIÓN', W / 2, 48);
    ctx.fillStyle = '#f5f3ff';
    ctx.font = "26px 'VT323', monospace";
    ctx.fillText(`Objetivo ${Math.min(calibIndex + 1, CALIB_POINTS.length)} de ${CALIB_POINTS.length} — mirá el círculo con la nariz y aguantá`, W / 2, 78);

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

    // Objetivos validados
    for (let i = 0; i < calibIndex; i++) {
      const [fx, fy] = CALIB_POINTS[i];
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(fx * W, fy * H, 20, 0, Math.PI * 2); ctx.stroke();
    }

    // Flecha guía hacia el siguiente objetivo
    if (calibIndex < CALIB_POINTS.length - 1) {
      const [nfx, nfy] = CALIB_POINTS[calibIndex + 1];
      drawCalibArrow(calibTarget(), { x: nfx * W, y: nfy * H });
    }

    // Objetivo actual
    const target = calibTarget();
    const pulse = 1 + Math.sin(calibPulse * 6) * 0.1;
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#ff2bd6';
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
    // Cruz central del objetivo
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(target.x - 12, target.y); ctx.lineTo(target.x + 12, target.y);
    ctx.moveTo(target.x, target.y - 12); ctx.lineTo(target.x, target.y + 12);
    ctx.stroke();

    // Aviso si no se ve la cara
    if (!lastNose) {
      if (faceLostT > 0.5) {
        ctx.fillStyle = '#ff3131';
        ctx.font = "20px 'Press Start 2P', monospace";
        ctx.fillText('ROSTRO PERDIDO — BUSCÁ LA CÁMARA', W / 2, H - 90);
        ctx.font = "26px 'VT323', monospace";
        ctx.fillText('Entrá de nuevo en la cámara con buena luz — el progreso se conserva', W / 2, H - 58);
      }
    } else {
      ctx.fillStyle = '#39ff14';
      ctx.font = "24px 'VT323', monospace";
      ctx.fillText('CARA DETECTADA — EL CAÑÓN DISPARA SOLO', W / 2, H - 40);
      drawNoseMarker(lastNose);
    }
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeT > 0) {
      const mag = shakeT * 18;
      ctx.translate(rand(-mag, mag), rand(-mag, mag));
    }
    drawWorldBackground();

    if (mode === 'calibrate') {
      drawCalibration();
      drawParticlesAndTexts();
      ctx.restore();
      return;
    }

    // OVNI (con luces que parpadean en secuencia)
    if (ufo) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprites.ufo, ufo.x - 26, ufo.y - 10, 52, 20);
      const blinkPhase = Math.floor(animClock * 5) % 3;
      const lights = [ufo.x - 15, ufo.x, ufo.x + 15];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === blinkPhase ? '#ffe600' : '#3a3a4e';
        ctx.fillRect(lights[i] - 2, ufo.y + 4, 4, 3);
      }
    }

    // Invasores (pack 32x32 con 3 cuadros; respaldo: sprites pixel)
    const frame = Math.floor(animClock * 1.6) % 2 === 0 ? 'A' : 'B';
    for (const a of aliens) {
      if (!a.alive) continue;
      const p = alienPos(a);
      ctx.imageSmoothingEnabled = false;
      const frames = invaderArt.ready ? invaderArt.rows[a.row] : null;
      if (frames && frames.length) {
        const fr = frames[Math.floor(animClock * 3.5) % frames.length];
        ctx.drawImage(fr, p.x - a.type.w / 2, p.y - a.type.h / 2, a.type.w, a.type.h);
      } else {
        const key = frame === 'A' ? a.type.a : a.type.b;
        ctx.drawImage(sprites[key], p.x - a.type.w / 2, p.y - a.type.h / 2, a.type.w, a.type.h);
      }
    }

    // Misiles del jugador
    if (shipArt.ready && shipArt.bullet.length) {
      // Proyectil animado del pack (cabeza brillante + chispas)
      const bf = shipArt.bullet[Math.floor(animClock * 18) % shipArt.bullet.length];
      ctx.imageSmoothingEnabled = false;
      for (const b of playerBullets) {
        ctx.drawImage(bf, b.x - 17, b.y - 17, 34, 34);
      }
    } else {
      // Respaldo: cápsula blanca con punta roja
      for (const b of playerBullets) {
        ctx.fillStyle = '#f5f3ff';
        ctx.fillRect(b.x - 2, b.y - 12, 4, 12);
        ctx.fillStyle = '#ff3131';
        ctx.fillRect(b.x - 3, b.y - 17, 6, 6);
      }
    }
    // Balas enemigas (zigzag magenta)
    ctx.fillStyle = '#ff2bd6';
    for (const b of enemyBullets) {
      const wob = Math.sin(b.wobble) * 3;
      ctx.fillRect(b.x - 2 + wob, b.y - 7, 4, 6);
      ctx.fillRect(b.x + wob, b.y, 4, 6);
    }

    // Nave del jugador (pack Foozle con estados de daño y escudo)
    if (shipArt.ready) {
      const S = 64; // tamaño en pantalla del cuadro de 48 px
      // Llama del motor súper cargado (animada, se dibuja debajo del casco)
      if (shipArt.engine.length) {
        const ef = shipArt.engine[Math.floor(animClock * 14) % shipArt.engine.length];
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(ef, playerX - S / 2, playerY - S / 2, S, S);
      }
      // Casco según vidas: intacto → leve → muy dañada → destruida (game over)
      const hull = over ? shipArt.hullDamaged
        : (lives >= 3 ? shipArt.hullFull
          : (lives === 2 ? shipArt.hullSlight : shipArt.hullVery));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(hull, playerX - S / 2, playerY - S / 2, S, S);
      // Escudo de invencibilidad tras recibir un impacto
      if (invulnT > 0 && shipArt.shield.length) {
        const fading = invulnT < 0.6;
        const alpha = fading && Math.floor(animClock * 10) % 2 === 0 ? 0.4 : 1;
        const sf = shipArt.shield[Math.floor(animClock * 12) % shipArt.shield.length];
        ctx.globalAlpha = alpha;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sf, playerX - 40, playerY - 40, 80, 80);
        ctx.globalAlpha = 1;
      }
      // Fogonazo del cañón al disparar
      if (animClock - lastShotT < 0.08) {
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#ffe600';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(playerX, playerY - 28, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    } else {
      // Respaldo: sprite pixel verde original (parpadea al ser invulnerable)
      const blinkOff = invulnT > 0 && Math.floor(animClock * 8) % 2 === 0;
      if (!blinkOff) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sprites.ship, playerX - 30, playerY - 16, 60, 34);
        ctx.fillStyle = '#05f1ff';
        ctx.fillRect(playerX - 3, playerY - 18, 6, 5);
        const flame = Math.random() < 0.5 ? '#ff9f1c' : '#ffe600';
        ctx.fillStyle = flame;
        ctx.fillRect(playerX - 4, playerY + 18, 8, 6 + Math.random() * 6);
        // Fogonazo del cañón al disparar
        if (animClock - lastShotT < 0.08) {
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#ffe600';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(playerX, playerY - 20, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }

    drawParticlesAndTexts();

    // Línea de suelo
    ctx.strokeStyle = '#05f1ff';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.shadowColor = '#05f1ff';
    ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(0, H - 18); ctx.lineTo(W, H - 18); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;

    // Pista de controles al comenzar
    if (hintT > 0) {
      ctx.globalAlpha = Math.min(1, hintT / 2) * (0.75 + 0.25 * Math.sin(animClock * 6));
      ctx.fillStyle = 'rgba(5, 5, 26, 0.7)';
      roundRect(W / 2 - 330, H - 66, 660, 34, 4);
      ctx.fill();
      ctx.fillStyle = '#ffe600';
      ctx.font = "25px 'VT323', monospace";
      ctx.textAlign = 'center';
      ctx.fillText('LA NARIZ MUEVE LA NAVE  ·  DISPARO AUTOMÁTICO', W / 2, H - 42);
      ctx.globalAlpha = 1;
    }

    // Aviso de cara perdida
    if (!lastNose && faceLostT > 1.2) {
      if (Math.floor(animClock * 2.2) % 2 === 0) {
        ctx.fillStyle = '#ff3131';
        ctx.font = "17px 'Press Start 2P', monospace";
        ctx.textAlign = 'center';
        ctx.fillText('SIN CARA: CENTRATE FRENTE A LA CÁMARA', W / 2, H - 90);
      }
    }

    // Flash rojo
    if (flashT > 0) {
      ctx.fillStyle = `rgba(255, 49, 49, ${flashT * 0.5})`;
      ctx.fillRect(-30, -30, W + 60, H + 60);
    }
    ctx.restore();
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    if (window.CameraSys) CameraSys.drawFacePreview();
    if (paused) { return; }
    lastNose = currentNose();
    update(dt, lastNose);
    render();
  }

  // ── API pública ─────────────────────────────────────────────────
  function init() {
    canvas = $('#space-canvas');
    if (!canvas) return false;
    ctx = canvas.getContext('2d');
    buildSprites();
    loadShipArt();      // asíncrono; el juego arranca igual con el respaldo
    loadInvaderArt();   // ídem para las naves invasoras
    loadDefenseArt();   // ídem para los edificios defensores
    stars = Array.from({ length: 80 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      size: Math.random() < 0.75 ? 1 : 2,
      speed: rand(18, 70),
      alpha: rand(0.35, 1),
      color: ['#ffffff', '#05f1ff', '#ff2bd6', '#ffe600'][(Math.random() * 4) | 0],
    }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && running && !over && !paused) setPaused(true);
    });
    return true;
  }

  function start(opts) {
    onGameOver = (opts && opts.onGameOver) || null;
    onLevelUp = (opts && opts.onLevelUp) || null;
    hiScore = Number(opts && opts.hiScore) || 0;
    score = 0; lives = 3; level = 1; kills = 0;
    playerX = W / 2; playerY = H * 0.68;
    shipTargetX = playerX; shipTargetY = playerY;
    invulnT = 0;
    playerBullets = []; enemyBullets = []; particles = []; texts = []; rings = [];
    ufo = null; ufoTimer = rand(10, 16);
    enemyFireTimer = 1.6;
    animClock = 0; shakeT = 0; flashT = 0; hintT = 0;
    fireCooldown = 0; lastShotT = -9; marchStep = 0; marchTimer = 0;
    over = false; paused = false;
    buildBunkers();
    spawnWave();
    resetCalibration();
    lastNose = null;
    lastTime = performance.now();
    updateHud();
    updateLivesHud();
    $('#space-pause')?.classList.add('hidden');
    running = true;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    paused = false;
    cancelAnimationFrame(raf);
    clearTimeout(endTimer);
  }

  function setPaused(value) {
    if (!running || over) return;
    paused = !!value;
    $('#space-pause')?.classList.toggle('hidden', !paused);
    if (!paused) lastTime = performance.now();
  }

  function togglePause() { setPaused(!paused); }
  function isPaused() { return paused; }

  return { init, start, stop, setPaused, togglePause, isPaused };
})();
