/* ══════════════════════════════════════════════════════════
   ANIMAL CROSSING: ¡CRUZA LA AUTOPISTA!
   Juego 3 de PIXEL ARCADE.
   El animal avanza UN CADAJO por cada sonido de animal reconocido
   (control por voz real, sin teclado ni mouse).
   ══════════════════════════════════════════════════════════ */
window.AnimalCrossing = (function () {
  'use strict';

  const W = 900, H = 620;
  const LANE_H = 78;
  const PLAYER_SCREEN_Y = H - 130;   // fila fija donde está el jugador
  const PLAYER_X = 450;
  const HOP_MS = 150;
  const SPEED_LABEL = { chicken: 'pio pio', cow: 'muuu', sheep: 'bee bee', duck: 'cuac cuac' };

  const ANIMAL_LIST = ['chicken', 'cow', 'sheep', 'duck'];
  // Audios de referencia (los mismos que se usaron para entrenar el clasificador)
  const CALL_SRC = {
    cow: 'assets/sounds/cow.mp3',
    sheep: 'assets/sounds/sheep.mp3',
    duck: 'assets/sounds/duck.mp3',
  };
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  // ── Estado ──────────────────────────────────────────────────────
  let canvas = null, ctx = null, stage = null;
  let setupEl = null, hudEl = null;
  let running = false, paused = false, over = false, started = false;

  let selected = 'chicken';
  let playerRow = 0;          // fila absoluta del jugador
  let score = 0;
  let roadsCrossed = 0;
  let rows = new Map();       // índice absoluto -> fila
  let hop = null;             // { from, to, t0 }
  let pendingHops = 0;        // saltos encolados (sonidos seguidos)
  let lastSound = '';
  let lastSoundAt = 0;
  let flash = 0;              // destello al reconocer un sonido
  let deathAt = 0;
  let rngSeed = 12345;

  function rnd() {
    rngSeed = (rngSeed * 1664525 + 1013904223) % 4294967296;
    return rngSeed / 4294967296;
  }
  const pickOne = (arr) => arr[(rnd() * arr.length) | 0];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ── Biomas ──────────────────────────────────────────────────────
  const BIOMES = [
    { name: 'CAMPO',      grass: ['#3fa93b', '#349a31'], road: '#3a3a44', sky: '#7fd7ff', tree: '#1f7a2e', accent: '#ffe600' },
    { name: 'BARRIO',     grass: ['#4bb04a', '#43a442'], road: '#40404c', sky: '#9fe0ff', tree: '#256b2f', accent: '#ff9f1c' },
    { name: 'CIUDAD',     grass: ['#4a4a55', '#42424d'], road: '#2f2f38', sky: '#5f6f8f', tree: '#2b3a4a', accent: '#00f0ff' },
    { name: 'DESIERTO',   grass: ['#d8b96a', '#cbaa5b'], road: '#6b5a3f', sky: '#ffd98a', tree: '#7a5c22', accent: '#ff5c5c' },
    { name: 'NOCHE',      grass: ['#2a4a3a', '#234034'], road: '#22222c', sky: '#1a1a3a', tree: '#16321f', accent: '#b537f5' },
  ];
  function biomeFor(row) {
    const i = ((Math.floor(row / 11) % BIOMES.length) + BIOMES.length) % BIOMES.length;
    return BIOMES[i];
  }

  // ── Vehicles ───────────────────────────────────────────────────
  const VEHICLES = {
    moto:  { w: 46, h: 30, speed: 210, colors: ['#ff3131', '#2f2f38'], name: 'moto' },
    car:   { w: 62, h: 36, speed: 150, colors: ['#05f1ff', '#1a1a40'], name: 'auto' },
    truck: { w: 96, h: 44, speed: 108, colors: ['#ff9f1c', '#8a4b12'], name: 'camion' },
    bus:   { w: 126, h: 46, speed: 96, colors: ['#ffe600', '#b39b00'], name: 'bondi' },
  };

  // ── Generación del mundo ───────────────────────────────────────
  function difficulty() { return Math.min(6, Math.floor(score / 8)); }

  function makeRow(index) {
    const diff = difficulty();
    // patrón: pasto, calle, pasto, calle... con calles dobles a mayor dificultad
    let isRoad = (index % 2 === 1);
    if (diff >= 3 && index % 7 === 3) isRoad = true;
    if (diff >= 5 && index % 11 === 5) isRoad = true;

    const biome = biomeFor(index);
    if (!isRoad) {
      const deco = [];
      const count = 2 + ((rnd() * 3) | 0);
      for (let i = 0; i < count; i++) {
        deco.push({
          kind: rnd() < 0.55 ? 'tree' : 'bush',
          x: rnd() * (W - 60) + 30,
          flip: rnd() < 0.5,
        });
      }
      return { type: 'grass', biome, deco, index };
    }

    const dir = (index % 4 === 1) ? 1 : -1;
    const vehicles = [];
    const count = 1 + ((rnd() * (1 + diff * 0.35)) | 0);
    for (let i = 0; i < count; i++) {
      const pool = ['car'];
      if (diff >= 1) pool.push('moto');
      if (diff >= 2) pool.push('truck');
      if (diff >= 4) pool.push('bus');
      const kind = pickOne(pool);
      const spec = VEHICLES[kind];
      vehicles.push({
        kind,
        x: rnd() * W,
        w: spec.w,
        h: spec.h,
        speed: spec.speed * (1 + diff * 0.13) * (0.85 + rnd() * 0.35),
        phase: rnd() * Math.PI * 2,
      });
    }
    return { type: 'road', biome, dir, vehicles, index };
  }

  function getRow(index) {
    let r = rows.get(index);
    if (!r) { r = makeRow(index); rows.set(index, r); }
    return r;
  }

  function ensureRows() {
    for (let i = playerRow - 6; i <= playerRow + 14; i++) getRow(i);
    // limpia filas muy atrás
    for (const key of rows.keys()) if (key < playerRow - 8) rows.delete(key);
  }

  // ── Sprites pixel art (dibujo por rectángulos) ────────────────
  function drawAnimal(g, key, cx, baseY, s, frame) {
    const px = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(cx + (a - 16) * s, baseY + (b - 16) * s, w * s, h * s); };
    const eye = (a, b) => { g.fillStyle = '#10101a'; g.fillRect(cx + (a - 16) * s, baseY + (b - 16) * s, s, s); };
    const hopLift = frame === 1 ? -Math.round(1.5 * s) : 0;
    g.save();
    g.translate(0, hopLift);

    if (key === 'chicken') {
      px(11, 4, 6, 2, '#ff3131'); px(12, 2, 4, 2, '#ff3131');
      px(10, 6, 8, 6, '#f7f4ea'); px(8, 11, 12, 8, '#f7f4ea');
      px(18, 9, 4, 2, '#ff9f1c');
      px(6, 13, 3, 4, '#f7f4ea');
      px(11, 19, 2, 3, '#ff9f1c'); px(16, 19, 2, 3, '#ff9f1c');
      eye(15, 8);
    } else if (key === 'cow') {
      px(9, 5, 10, 6, '#f7f4ea');
      px(8, 4, 2, 3, '#d9d2c0'); px(18, 4, 2, 3, '#d9d2c0');
      px(6, 11, 16, 8, '#f7f4ea');
      px(8, 12, 5, 4, '#2b2b33'); px(17, 15, 4, 3, '#2b2b33');
      px(11, 18, 6, 3, '#ff9fb0');
      px(9, 19, 2, 3, '#2b2b33'); px(16, 19, 2, 3, '#2b2b33');
      eye(12, 8); eye(16, 8);
    } else if (key === 'sheep') {
      px(9, 6, 10, 5, '#6b5a4a');
      px(7, 10, 14, 9, '#f2ece0'); px(5, 12, 3, 5, '#f2ece0'); px(20, 12, 3, 5, '#f2ece0');
      px(11, 19, 2, 3, '#6b5a4a'); px(16, 19, 2, 3, '#6b5a4a');
      eye(12, 8); eye(16, 8);
    } else if (key === 'duck') {
      px(10, 6, 8, 6, '#ffe600');
      px(17, 9, 5, 3, '#ff9f1c');
      px(6, 12, 16, 7, '#ffe600'); px(18, 14, 4, 3, '#f2d24a');
      px(9, 19, 2, 3, '#ff9f1c'); px(16, 19, 2, 3, '#ff9f1c');
      eye(15, 8);
    } else { // vaca/oveja ya cubiertas: respaldo = gallina
      px(11, 4, 6, 2, '#ff3131'); px(12, 2, 4, 2, '#ff3131');
      px(10, 6, 8, 6, '#f7f4ea'); px(8, 11, 12, 8, '#f7f4ea');
      px(18, 9, 4, 2, '#ff9f1c');
      px(11, 19, 2, 3, '#ff9f1c'); px(16, 19, 2, 3, '#ff9f1c');
      eye(15, 8);
    }
    g.restore();
  }

  function drawVehicle(g, v, x, y, t) {
    const spec = VEHICLES[v.kind];
    const s = 2;
    const w = spec.w, h = spec.h;
    const body = spec.colors[0], dark = spec.colors[1];
    const px = (a, b, ww, hh, c) => { g.fillStyle = c; g.fillRect(x + a * s, y + b * s, ww * s, hh * s); };
    const wob = Math.sin(t * 8 + v.phase) * 0.5;

    if (v.kind === 'moto') {
      px(4, 6, 14, 5, dark); px(6, 3, 10, 4, body);
      px(8, 0, 4, 3, '#f5f3ff');
      px(2, 10, 4, 4, '#10101a'); px(16, 10, 4, 4, '#10101a');
    } else {
      px(0, 6 + wob, w, h - 12, body);
      px(0, 6 + wob, w, 3, '#ffffff');
      // ventanas
      const winCols = Math.max(1, Math.floor((w - 8) / 12));
      for (let i = 0; i < winCols; i++) px(6 + i * 12, 8 + wob, 8, 5, '#cfefff');
      // luces
      px(w - 4, 12 + wob, 3, 3, '#ffe600');
      px(1, 12 + wob, 3, 3, '#ff3131');
      // ruedas
      const wheels = Math.max(2, Math.floor(w / 22));
      for (let i = 0; i < wheels; i++) {
        px(6 + i * 22, h - 6 + wob, 9, 6, '#10101a');
        px(8 + i * 22, h - 5 + wob, 5, 3, '#5a5a72');
      }
    }
  }

  // ── HUD (DOM) ──────────────────────────────────────────────────
  function updateHud() {
    const s = $('#ac-hud-score');
    if (s) s.textContent = score;
    const a = $('#ac-hud-animal');
    if (a) a.textContent = (Voice.ANIMALS[selected] || {}).label || '';
    const snd = $('#ac-hud-sound');
    if (snd) snd.textContent = lastSound || '—';
    const mic = $('#ac-hud-mic');
    if (mic) mic.textContent = Voice.isActive() ? 'ACTIVO' : 'APAGADO';
    const bar = $('#ac-mic-bar');
    if (bar) bar.style.width = Math.round(clamp(Voice.getLevel(), 0, 1) * 100) + '%';
  }

  // ── Sonidos de referencia (los mismos que entrenan al clasificador) ──
  let callAudio = null;
  let chirpCtx = null;

  function playCall(key) {
    // Mientras suena el ejemplo silenciamos el reconocimiento: el micrófono
    // escucharía el parlante y lo tomaría como si fuera el jugador.
    Voice.suppress(3600);
    if (CALL_SRC[key]) {
      try {
        if (callAudio) { callAudio.pause(); callAudio.currentTime = 0; }
        callAudio = new Audio(CALL_SRC[key]);
        callAudio.volume = 0.95;
        callAudio.onended = () => Voice.suppress(400);
        const p = callAudio.play();
        if (p && p.catch) p.catch(() => { /* autoplay bloqueado */ });
        return;
      } catch (_) { /* sin audio: seguimos */ }
    }
    chirp();
  }

  // «pio pio» sintetizado (la gallina no tiene audio de referencia)
  function chirp() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!chirpCtx) chirpCtx = new AC();
      if (chirpCtx.state === 'suspended') chirpCtx.resume();
      const t0 = chirpCtx.currentTime;
      for (let i = 0; i < 2; i++) {
        const o = chirpCtx.createOscillator();
        const g = chirpCtx.createGain();
        const t = t0 + i * 0.22;
        o.type = 'square';
        o.frequency.setValueAtTime(1400, t);
        o.frequency.exponentialRampToValueAtTime(2400, t + 0.06);
        o.frequency.exponentialRampToValueAtTime(1100, t + 0.15);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        o.connect(g).connect(chirpCtx.destination);
        o.start(t);
        o.stop(t + 0.18);
      }
      setTimeout(() => Voice.suppress(400), 600);
    } catch (_) { /* sin audio */ }
  }

  // ── Voz → salto ────────────────────────────────────────────────
  function onVoice(res) {
    if (!res || !res.animal) return;
    const label = (Voice.ANIMALS[res.animal] || {}).label || res.animal;
    const pct = Math.round((res.confidence || 0) * 100);
    const det = $('#ac-detect');
    if (det) {
      det.textContent = (res.animal === selected ? '✓ ' : '✗ ') + label + ' · ' + pct + '%';
      det.className = 'ac-detect ' + (res.animal === selected ? 'is-ok' : 'is-bad');
    }
    if (res.animal === selected) {
      lastSound = label + ' · ' + SPEED_LABEL[res.animal];
      flash = 1;
      doHop();
      if (window.AudioSys) AudioSys.sfx.button();
    } else {
      lastSound = '¡' + label + '! (no es tu animal)';
      if (window.AudioSys) AudioSys.sfx.bunkerHit();
    }
    lastSoundAt = performance.now();
    updateHud();
  }

  // ── Salto ───────────────────────────────────────────────────────
  // Un sonido = un salto. Si llegan sonidos seguidos durante el salto,
  // se encolan (hasta 2) para que "pio pio pio" avance tres casilleros.
  function doHop() {
    if (over || !started) return;
    if (hop) { pendingHops = Math.min(2, pendingHops + 1); return; }
    startHop();
  }

  function startHop() {
    const from = playerRow;
    playerRow += 1;
    hop = { from, to: playerRow, t0: performance.now() };
    ensureRows();

    // ¿terminó de cruzar una calle?
    const prev = getRow(from);
    const now = getRow(playerRow);
    if (prev.type === 'road' && now.type === 'grass') {
      roadsCrossed += 1;
      score += 10;
      if (window.AudioSys) AudioSys.sfx.levelUp();
      showBanner('¡CALLE CRUZADA!  +10');
    } else {
      score += 1;
    }
    updateHud();
  }

  function showBanner(text) {
    const el = $('#ac-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(() => el.classList.add('hidden'), 1200);
  }

  // ── Colisiones ─────────────────────────────────────────────────
  function checkHit() {
    if (over || !started) return;
    const row = getRow(playerRow);
    if (row.type !== 'road') return;
    for (const v of row.vehicles) {
      const half = v.w * 1; // ancho dibujado = w (px de diseño * 2)
      const vx = v.x;
      if (vx + half > PLAYER_X - 22 && vx - half < PLAYER_X + 22) {
        die();
        return;
      }
    }
  }

  function die() {
    over = true;
    deathAt = performance.now();
    if (window.AudioSys) AudioSys.sfx.bomb();
    if (typeof onGameOverCb === 'function') {
      setTimeout(() => onGameOverCb({
        game: 'animal-crossing',
        score,
        level: Math.max(1, roadsCrossed),   // el nivel enviado al servidor son las calles cruzadas
        animal: selected,
        label2: 'CALLES',
        stat2: roadsCrossed,
        label3: 'RÉCORD',
        stat3: bestScore,
      }), 900);
    }
  }

  let onGameOverCb = null;

  // ── Render ──────────────────────────────────────────────────────
  function render(t) {
    ctx.clearRect(0, 0, W, H);

    const topRow = playerRow + 3;
    const bottomRow = playerRow - 5;
    const rowH = LANE_H;

    // Cielo
    const sky = biomeFor(playerRow + 4).sky;
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Nubes
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 240 + t * 12) % (W + 200)) - 100;
      const cy = 26 + (i % 3) * 18;
      ctx.fillRect(cx, cy, 46, 12);
      ctx.fillRect(cx + 10, cy - 8, 26, 10);
    }

    // Filas de atrás hacia adelante
    for (let r = bottomRow; r <= topRow; r++) {
      const row = getRow(r);
      const y = PLAYER_SCREEN_Y - (r - playerRow) * rowH;
      if (y < -rowH || y > H + rowH) continue;
      drawRow(row, y, rowH, t);
    }

    // Jugador
    let frame = 0;
    let py = PLAYER_SCREEN_Y;
    if (hop) {
      const p = Math.min(1, (performance.now() - hop.t0) / HOP_MS);
      frame = p < 0.5 ? 1 : 2;
      py -= Math.sin(p * Math.PI) * 26;
    }
    drawAnimal(ctx, selected, PLAYER_X, py + 18, 2, frame);

    // Destello al reconocer un sonido
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.25;
      ctx.fillStyle = '#39ff14';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    if (over) {
      const d = Math.min(1, (performance.now() - deathAt) / 300);
      ctx.fillStyle = `rgba(255,49,49,${d * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawRow(row, y, rowH, t) {
    const b = row.biome;
    if (row.type === 'grass') {
      ctx.fillStyle = b.grass[0];
      ctx.fillRect(0, y, W, rowH);
      ctx.fillStyle = b.grass[1];
      ctx.fillRect(0, y + rowH - 10, W, 10);
      // decoración
      for (const d of row.deco) {
        const dx = d.flip ? W - d.x : d.x;
        if (d.kind === 'tree') {
          ctx.fillStyle = '#5a3a1e';
          ctx.fillRect(dx - 5, y + rowH - 26, 10, 18);
          ctx.fillStyle = b.tree;
          ctx.fillRect(dx - 18, y + rowH - 56, 36, 32);
          ctx.fillRect(dx - 12, y + rowH - 64, 24, 12);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(dx - 14, y + rowH - 56, 10, 8);
        } else {
          ctx.fillStyle = b.tree;
          ctx.fillRect(dx - 14, y + rowH - 22, 28, 14);
          ctx.fillRect(dx - 8, y + rowH - 28, 16, 8);
        }
      }
      // flores
      ctx.fillStyle = b.accent;
      for (let i = 0; i < 4; i++) {
        const fx = ((i * 173 + row.index * 37) % W);
        ctx.fillRect(fx, y + 12 + (i % 2) * 8, 4, 4);
      }
    } else {
      ctx.fillStyle = b.road;
      ctx.fillRect(0, y, W, rowH);
      // líneas discontinuas
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      for (let x = 0; x < W; x += 48) ctx.fillRect(x + ((t * 30) % 48), y + rowH - 5, 24, 3);
      // vehículos
      for (const v of row.vehicles) {
        drawVehicle(ctx, v, v.x - v.w, y + 10, t);
      }
    }
  }

  // ── Loop ────────────────────────────────────────────────────────
  let lastT = 0;
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    const t = now / 1000;
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    if (paused || !started) { render(t); return; }

    // Salto en curso: al terminar, sigue con los saltos encolados
    if (hop) {
      const p = (performance.now() - hop.t0) / HOP_MS;
      if (p >= 1) {
        hop = null;
        if (pendingHops > 0) { pendingHops -= 1; startHop(); }
      }
    }

    // mover vehículos
    for (let r = playerRow - 4; r <= playerRow + 12; r++) {
      const row = getRow(r);
      if (row.type !== 'road') continue;
      for (const v of row.vehicles) {
        v.x += row.dir * v.speed * dt;
        const half = v.w;
        if (v.x > W + half) v.x = -half * 2;
        if (v.x < -half * 2) v.x = W + half;
      }
    }
    checkHit();
    updateHud();
    render(t);
    if (flash > 0) flash = Math.max(0, flash - dt * 2.2);
  }

  // ── Récord personal ────────────────────────────────────────────
  function getBest() {
    try { return Number(localStorage.getItem('pixel-arcade-ac-best') || 0); } catch (_) { return 0; }
  }
  function setBest(v) {
    try { localStorage.setItem('pixel-arcade-ac-best', String(v)); } catch (_) { /* modo privado */ }
  }
  let bestScore = 0;

  // ── API pública ─────────────────────────────────────────────────
  function init() {
    canvas = $('#ac-canvas');
    if (!canvas) return false;
    ctx = canvas.getContext('2d');
    stage = $('#ac-stage');
    setupEl = $('#ac-setup');
    bestScore = getBest();

    // Miniaturas de animales en la selección
    const picker = $('#ac-animals');
    if (picker) {
      picker.innerHTML = ANIMAL_LIST.map((key) => `
        <button type="button" class="ac-animal${key === selected ? ' is-active' : ''}" data-animal="${key}">
          <canvas class="ac-animal-art" width="32" height="32" data-art="${key}"></canvas>
          <span class="ac-animal-name">${(Voice.ANIMALS[key] || {}).label || key}</span>
          <span class="ac-animal-call">"${SPEED_LABEL[key]}"</span>
        </button>`).join('');
      $$('#ac-animals .ac-animal').forEach((btn) => {
        btn.addEventListener('click', () => {
          selected = btn.dataset.animal;
          $$('#ac-animals .ac-animal').forEach((b) => b.classList.toggle('is-active', b === btn));
          updateHud();
          const callEl = $('#ac-call');
          if (callEl) callEl.textContent = SPEED_LABEL[selected];
          const det = $('#ac-detect');
          if (det) { det.textContent = ''; det.className = 'ac-detect'; }
          Voice.setTarget(null);   // en la prueba de voz detectamos cualquier animal
          playCall(selected);
        });
      });
      // pintar miniaturas
      $$('#ac-animals canvas').forEach((cv) => {
        const g = cv.getContext('2d');
        g.imageSmoothingEnabled = false;
        drawAnimal(g, cv.dataset.art, 16, 16, 1, 0);
      });
    }

    $('#ac-mic-btn')?.addEventListener('click', toggleMic);
    $('#ac-play-btn')?.addEventListener('click', startRun);
    $('#ac-train-btn')?.addEventListener('click', trainVoice);
    $('#ac-listen')?.addEventListener('click', () => playCall(selected));
    return true;
  }

  async function toggleMic() {
    const btn = $('#ac-mic-btn');
    if (Voice.isActive()) {
      Voice.stop();
      if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
      updateHud();
      return;
    }
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'ACTIVANDO…'; }
      await Voice.start(onVoice);
      if (btn) btn.textContent = 'MICRÓFONO ACTIVO';
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = 'Hablá fuerte y claro: el juego reconoce tu voz.';
      loadBoard();
    } catch (err) {
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = (err && err.friendly) || Voice.describeError(err);
      if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  let training = false;

  function trainVoice() {
    const hint = $('#ac-mic-hint');
    const btn = $('#ac-train-btn');
    if (!Voice.isActive()) { if (hint) hint.textContent = 'Activá el micrófono primero.'; return; }
    const label = (Voice.ANIMALS[selected] || {}).label || selected;

    if (!training) {
      Voice.trainStart(selected);
      training = true;
      if (btn) btn.textContent = 'GUARDAR MI VOZ';
      if (hint) hint.textContent = 'Escuchá el ejemplo y hacé "' + SPEED_LABEL[selected] + '" 2 o 3 veces. Después tocá GUARDAR MI VOZ.';
      return;
    }

    training = false;
    const count = Voice.getTrainingCount();
    const tpl = Voice.trainStop();
    if (btn) btn.textContent = 'ENTRENAR MI VOZ';
    if (tpl) {
      if (hint) hint.textContent = '¡Listo! Voz entrenada para ' + label + ' (' + count + ' muestra' + (count === 1 ? '' : 's') + ').';
      const det = $('#ac-detect');
      if (det) { det.textContent = '✓ ' + label + ' entrenada'; det.className = 'ac-detect is-ok'; }
    } else if (hint) {
      hint.textContent = 'No se escuchó ningún sonido. Probá de nuevo con el micrófono activo.';
    }
  }

  async function startRun() {
    if (!Voice.isActive()) {
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = 'Primero activá el micrófono.';
      return;
    }
    // nombre del jugador
    const nameEl = $('#ac-name');
    let player = window.__acPlayer || null;
    if (nameEl && nameEl.value.trim()) {
      try {
        const res = await Api.registerPlayer(nameEl.value.trim());
        player = res.player;
        window.__acPlayer = player;
      } catch (err) { /* si falla, seguimos sin guardar */ }
    }
    onGameOverCb = onGameOverCb; // se conserva el callback registrado por app.js

    Voice.setTarget(selected);   // detección temprana enfocada en el animal elegido
    setupEl?.classList.add('hidden');
    started = true;
    over = false;
    paused = false;
    score = 0;
    roadsCrossed = 0;
    playerRow = 0;
    hop = null;
    rows = new Map();
    rngSeed = (Date.now() & 0x7fffffff) || 12345;
    ensureRows();
    updateHud();
    running = true;
    lastT = performance.now();
    requestAnimationFrame(loop);
  }
  async function loadBoard() {
    const el = $('#ac-board');
    if (!el) return;
    try {
      const data = await Api.getRanking('animal-crossing');
      const rows2 = data.rows || [];
      if (!rows2.length) { el.innerHTML = '<li class="ac-board-empty">Todavía no hay puntuaciones. ¡Sé el primero!</li>'; return; }
      el.innerHTML = rows2.slice(0, 5).map((r, i) => `
        <li><span class="ac-board-pos">${i + 1}°</span>
          <span class="ac-board-name">${r.nombre}</span>
          <span class="ac-board-animal">${(Voice.ANIMALS[r.animal] || {}).label || ''}</span>
          <span class="ac-board-score">${r.score}</span></li>`).join('');
    } catch (_) {
      el.innerHTML = '<li class="ac-board-empty">Sin conexión con el servidor</li>';
    }
  }

  function open() {
    setupEl?.classList.remove('hidden');
    started = false;
    over = false;
    score = 0;
    roadsCrossed = 0;
    playerRow = 0;
    rows = new Map();
    rngSeed = (Date.now() & 0x7fffffff) || 12345;
    ensureRows();
    loadBoard();
    const nameEl = $('#ac-name');
    if (nameEl && !nameEl.value) {
      try {
        const raw = localStorage.getItem('pixel-arcade-player');
        if (raw) nameEl.value = JSON.parse(raw).nombre || '';
      } catch (_) { /* modo privado */ }
    }
    updateHud();
    running = true;
    lastT = performance.now();
    requestAnimationFrame(loop);
  }

  function close() {
    running = false;
    started = false;
    training = false;
    Voice.setTarget(null);
    Voice.stop();
    if (callAudio) { try { callAudio.pause(); } catch (_) { /* ya detenido */ } callAudio = null; }
    const btn = $('#ac-mic-btn');
    if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
    const trainBtn = $('#ac-train-btn');
    if (trainBtn) trainBtn.textContent = 'ENTRENAR MI VOZ';
    const hint = $('#ac-mic-hint');
    if (hint) hint.textContent = '';
    const det = $('#ac-detect');
    if (det) { det.textContent = ''; det.className = 'ac-detect'; }
  }

  function setPaused(v) {
    if (!running || over) return;
    paused = !!v;
    const veil = $('#ac-pause');
    if (veil) veil.classList.toggle('hidden', !paused);
  }

  function togglePause() { setPaused(!paused); }

  function restart() {
    score = 0; roadsCrossed = 0; playerRow = 0; hop = null; over = false; paused = false;
    rows = new Map();
    rngSeed = (Date.now() & 0x7fffffff) || 999;
    ensureRows();
    updateHud();
  }

  return {
    init, open, close, start: startRun, stop: close,
    setPaused, togglePause, restart,
    onGameOver(cb) { onGameOverCb = cb; },
    getScore() { return score; },
    isStarted() { return started; },
  };
})();
