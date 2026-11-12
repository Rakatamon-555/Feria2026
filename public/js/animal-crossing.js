/* ══════════════════════════════════════════════════════════
   ANIMAL CROSSING: ¡CRUZA LA AUTOPISTA!
   Juego 3 de PIXEL ARCADE.
   La gallina avanza UN CASILLERO cada vez que el jugador dice
   «AVANZA» (control por voz real, sin teclado ni mouse).
   ══════════════════════════════════════════════════════════ */
window.AnimalCrossing = (function () {
  'use strict';

  const W = 900, H = 620;
  const LANE_H = 78;
  const PLAYER_SCREEN_Y = H - 130;   // fila fija donde está el jugador
  const PLAYER_X = 450;
  const HOP_MS = 150;
  const PLAYER_ANIMAL = 'chicken';   // la gallina es la protagonista
  const CONTROL_WORD = 'AVANZA';
  const $ = (sel) => document.querySelector(sel);

  // ── Estado ──────────────────────────────────────────────────────
  let canvas = null, ctx = null, stage = null;
  let setupEl = null, hudEl = null;
  let running = false, paused = false, over = false, started = false;

  let playerRow = 0;          // fila absoluta del jugador
  let score = 0;
  let roadsCrossed = 0;
  let rows = new Map();       // índice absoluto -> fila
  let hop = null;             // { from, to, t0 }
  let pendingHops = 0;        // saltos encolados (comandos seguidos)
  let lastSound = '';
  let lastSoundAt = 0;
  let flash = 0;              // destello al reconocer el comando
  let deathAt = 0;
  let rngSeed = 12345;
  let badgeFlashUntil = 0;    // cartel «¡AVANZA!» en pantalla
  let detectUntil = 0;        // aviso de la pantalla de inicio
  let lastHeardShown = '';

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
    const now = performance.now();
    const s = $('#ac-hud-score');
    if (s) s.textContent = score;

    const control = $('#ac-hud-animal');
    if (control) control.textContent = CONTROL_WORD;

    if (lastSound && lastSoundAt && now - lastSoundAt > 3500) lastSound = '';
    const snd = $('#ac-hud-sound');
    if (snd) snd.textContent = lastSound || '—';

    const state = window.Voice ? Voice.getState() : 'off';
    const mic = $('#ac-hud-mic');
    if (mic) {
      mic.textContent = state === 'off' ? 'APAGADO'
        : state === 'error' ? 'ERROR'
        : state === 'speech' ? 'TE ESCUCHO'
        : state === 'recognized' ? '¡AVANZA!'
        : 'ESCUCHANDO';
    }
    const bar = $('#ac-mic-bar');
    if (bar) {
      const lvl = window.Voice ? clamp(Voice.getLevel(), 0, 1) : 0;
      bar.style.width = Math.round(lvl * 100) + '%';
    }

    updateVoiceBadge(state);
    updateListenRow(state);
    updateHeard(now);
    updateDetect(now);
  }

  function updateVoiceBadge(state) {
    const badge = $('#ac-voice-badge');
    if (!badge) return;
    if (performance.now() < badgeFlashUntil) return;
    const textEl = $('#ac-voice-badge-text');
    let text = 'MICRÓFONO APAGADO';
    let cls = 'ac-voice-badge is-off';
    if (state === 'starting' || state === 'listening') {
      text = 'ESCUCHANDO…'; cls = 'ac-voice-badge is-on';
    } else if (state === 'speech') {
      text = 'TE ESCUCHO…'; cls = 'ac-voice-badge is-speech';
    } else if (state === 'recognized') {
      text = '¡AVANZA!'; cls = 'ac-voice-badge is-ok';
    } else if (state === 'error') {
      text = 'MICRÓFONO CON ERROR'; cls = 'ac-voice-badge is-error';
    }
    if (textEl && textEl.textContent !== text) textEl.textContent = text;
    if (badge.className !== cls) badge.className = cls;
  }

  function updateListenRow(state) {
    const row = $('#ac-listen-row');
    const text = $('#ac-listen-text');
    if (!row || !text) return;
    let label = 'MICRÓFONO APAGADO';
    let cls = 'ac-listen-row is-off';
    if (state === 'starting' || state === 'listening') {
      label = 'ESCUCHANDO…'; cls = 'ac-listen-row is-on';
    } else if (state === 'speech') {
      label = 'TE ESCUCHO…'; cls = 'ac-listen-row is-speech';
    } else if (state === 'recognized') {
      label = '✓ ¡AVANZA!'; cls = 'ac-listen-row is-ok';
    } else if (state === 'error') {
      label = 'MICRÓFONO CON ERROR'; cls = 'ac-listen-row is-error';
    }
    if (text.textContent !== label) text.textContent = label;
    if (row.className !== cls) row.className = cls;
  }

  function updateHeard(now) {
    const el = $('#ac-heard');
    if (!el) return;
    const heard = window.Voice ? Voice.getLastHeard() : '';
    const fresh = heard && window.Voice && Voice.getLastHeardAt
      && now - Voice.getLastHeardAt() <= 6000;
    const shown = fresh ? heard : '';
    if (shown !== lastHeardShown) {
      lastHeardShown = shown;
      el.textContent = shown ? 'Escuché: «' + shown + '»' : 'Escuché: —';
    }
  }

  function updateDetect(now) {
    const det = $('#ac-detect');
    if (!det) return;
    if (detectUntil && now >= detectUntil) {
      detectUntil = 0;
      det.textContent = '';
      det.className = 'ac-detect';
    }
  }

  function showDetect(text) {
    const det = $('#ac-detect');
    if (!det) return;
    det.textContent = text;
    det.className = 'ac-detect is-ok';
    detectUntil = performance.now() + 2200;
  }

  // ── Voz → paso ─────────────────────────────────────────────────
  // Un «avanza» = un casillero. «avanza, avanza» = dos pasos
  // (la partida encola hasta 2 saltos para que se sienta continuo).
  function onVoice(res) {
    if (!res || res.command !== 'advance') return;
    if (over || paused) return;
    const n = Math.floor(Number(res.count));
    if (!Number.isFinite(n) || n < 1) return;
    const steps = clamp(n, 1, 2);
    lastSound = CONTROL_WORD + (steps > 1 ? ' ×' + steps : '');
    lastSoundAt = performance.now();
    flash = 1;
    for (let i = 0; i < steps; i++) doHop();
    if (window.AudioSys) AudioSys.sfx.button();

    showDetect('✓ ¡AVANZA!' + (steps > 1 ? ' ×' + steps : ''));
    badgeFlashUntil = performance.now() + 850;
    const badge = $('#ac-voice-badge');
    if (badge) badge.className = 'ac-voice-badge is-ok';
    const badgeText = $('#ac-voice-badge-text');
    if (badgeText) badgeText.textContent = '¡AVANZA!' + (steps > 1 ? ' ×' + steps : '');
    updateHud();
  }

  // ── Salto ───────────────────────────────────────────────────────
  // Un comando = un salto. Si llegan comandos seguidos durante el salto,
  // se encolan (hasta 2) para que «avanza, avanza» avance dos casilleros.
  function doHop() {
    if (over || !started || paused) return;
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
        animal: PLAYER_ANIMAL,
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
    drawAnimal(ctx, PLAYER_ANIMAL, PLAYER_X, py + 18, 2, frame);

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
    if (paused || !started) { updateHud(); render(t); return; }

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

    // Gallina grande en la pantalla de inicio (mismo sprite que en el juego)
    const hero = $('#ac-hero');
    if (hero) {
      const g = hero.getContext('2d');
      g.imageSmoothingEnabled = false;
      drawAnimal(g, PLAYER_ANIMAL, 36, 40, 2, 0);
    }

    $('#ac-mic-btn')?.addEventListener('click', toggleMic);
    $('#ac-play-btn')?.addEventListener('click', startRun);
    return true;
  }

  async function toggleMic() {
    const btn = $('#ac-mic-btn');
    const hint = $('#ac-mic-hint');
    if (window.Voice && Voice.isActive()) {
      Voice.stop();
      if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
      if (hint) hint.textContent = 'Micrófono apagado.';
      updateHud();
      return;
    }
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'ACTIVANDO…'; }
      await Voice.start(onVoice);
      if (btn) btn.textContent = 'MICRÓFONO ACTIVO';
      if (hint) hint.textContent = 'Decí «AVANZA» para que la gallina avance.';
      loadBoard();
    } catch (err) {
      if (hint) hint.textContent = (err && err.friendly) || Voice.describeError(err);
      if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Activa el reconocimiento sin que el jugador tenga que tocar otro botón.
  async function ensureVoice() {
    if (!window.Voice) return false;
    if (Voice.isActive()) return true;
    try {
      await Voice.start(onVoice);
      const btn = $('#ac-mic-btn');
      if (btn) btn.textContent = 'MICRÓFONO ACTIVO';
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = 'Decí «AVANZA» para que la gallina avance.';
      return true;
    } catch (err) {
      if (err && err.name === 'stopped') return false;
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = (err && err.friendly) || Voice.describeError(err);
      const btn = $('#ac-mic-btn');
      if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
      return false;
    }
  }

  async function startRun() {
    const micOk = await ensureVoice();
    if (!micOk) {
      const hint = $('#ac-mic-hint');
      if (hint) hint.textContent = 'El control es por voz: activá el micrófono y decí «AVANZA».';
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

    setupEl?.classList.add('hidden');
    started = true;
    over = false;
    paused = false;
    score = 0;
    roadsCrossed = 0;
    playerRow = 0;
    hop = null;
    pendingHops = 0;
    lastSound = '';
    lastSoundAt = 0;
    badgeFlashUntil = 0;
    detectUntil = 0;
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
    paused = false;
    score = 0;
    roadsCrossed = 0;
    playerRow = 0;
    hop = null;
    pendingHops = 0;
    lastSound = '';
    lastSoundAt = 0;
    badgeFlashUntil = 0;
    detectUntil = 0;
    lastHeardShown = '';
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
    // El overlay se abre con un clic del jugador: aprovechamos para pedir
    // el micrófono y empezar a escuchar sin pasos extra.
    ensureVoice();
  }

  function close() {
    running = false;
    started = false;
    over = false;
    if (window.Voice) Voice.stop();
    badgeFlashUntil = 0;
    detectUntil = 0;
    lastSound = '';
    lastSoundAt = 0;
    lastHeardShown = '';
    const btn = $('#ac-mic-btn');
    if (btn) btn.textContent = 'ACTIVAR MICRÓFONO';
    const hint = $('#ac-mic-hint');
    if (hint) hint.textContent = '';
    const det = $('#ac-detect');
    if (det) { det.textContent = ''; det.className = 'ac-detect'; }
    updateHud();
  }

  function setPaused(v) {
    if (!running || over) return;
    paused = !!v;
    const veil = $('#ac-pause');
    if (veil) veil.classList.toggle('hidden', !paused);
  }

  function togglePause() { setPaused(!paused); }

  function restart() {
    score = 0; roadsCrossed = 0; playerRow = 0; hop = null; pendingHops = 0;
    over = false; paused = false;
    lastSound = ''; lastSoundAt = 0; badgeFlashUntil = 0; detectUntil = 0;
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
    // Hook interno para verificar la lógica sin navegador.
    _debug: {
      onVoice,
      start() {
        started = true; over = false; paused = false;
        score = 0; roadsCrossed = 0; playerRow = 0;
        hop = null; pendingHops = 0;
        rows = new Map();
        ensureRows();
      },
      state() { return { score, playerRow, pendingHops, started, over, paused, hop: !!hop }; },
    },
  };
})();
