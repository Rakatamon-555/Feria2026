/* ══════════════════════════════════════════════════════════
   PIXEL ARCADE — App: sesión, navegación y pegamento general
   ══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const PLAYER_KEY = 'pixel-arcade-player';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  let currentPlayer = null;
  let currentGame = null;

  const screens = {
    register: $('#screen-register'),
    home: $('#screen-home'),
  };
  const overlays = {
    'fruit-slash': $('#game-fruit-slash'),
    'space-nose': $('#game-space-nose'),
  };
  const modal = $('#gameover-modal');
  const gateEl = $('#camera-gate');

  const GATE_KIND = {
    'fruit-slash': 'hand',
    'space-nose': 'face',
  };

  // ── Toast ───────────────────────────────────────────────────────
  let toastTimer = null;
  function toast(message, isError) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('toast-error', !!isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
  }

  // ── Sesión de jugador ───────────────────────────────────────────
  function readSession() {
    try {
      const raw = localStorage.getItem(PLAYER_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Number.isInteger(data.id) || typeof data.nombre !== 'string' || typeof data.curso !== 'string') return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  function saveSession(player) {
    try { localStorage.setItem(PLAYER_KEY, JSON.stringify(player)); } catch (_) { /* modo privado */ }
  }

  function clearSession() {
    try { localStorage.removeItem(PLAYER_KEY); } catch (_) { /* modo privado */ }
  }

  // ── Navegación entre pantallas ──────────────────────────────────
  function showRegister() {
    screens.home.classList.add('hidden');
    screens.register.classList.remove('hidden');
    window.scrollTo(0, 0);
    setTimeout(() => $('#input-nombre')?.focus(), 60);
  }

  function enterPlatform(player, opts) {
    currentPlayer = player;
    saveSession(player);
    $('#chip-nombre').textContent = player.nombre;
    const chipCurso = $('#chip-curso');
    chipCurso.textContent = player.curso || '';
    chipCurso.style.display = player.curso ? '' : 'none';
    screens.register.classList.add('hidden');
    screens.home.classList.remove('hidden');
    Ranking.setCurrentPlayer(player.id);
    Ranking.refresh();
    Ranking.refreshRecords();
    if (!opts || !opts.silent) {
      toast(`¡BIENVENIDO, ${player.nombre.split(' ')[0].toUpperCase()}! QUE COMIENCE LA FUNCIÓN`);
    }
    if (window.Mascot) Mascot.welcome(player.nombre);
  }

  async function fetchHiScore() {
    try {
      const { records } = await Api.getRecords();
      return records?.spaceNose?.score || 0;
    } catch (_) {
      return 0;
    }
  }

  // ── Overlays de juego ───────────────────────────────────────────
  function openGame(game) {
    if (!currentPlayer) { showRegister(); return; }
    const overlay = overlays[game];
    if (!overlay) return;
    currentGame = game;
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    if (window.AudioSys) AudioSys.sfx.coin(); // INSERT COIN

    promptGate(game);
  }

  function promptGate(game, opts) {
    if (!GATE_KIND[game]) return;
    const errEl = $('#gate-error');
    errEl.hidden = true;
    errEl.textContent = '';
    const btn = $('#btn-gate-start');
    btn.disabled = false;
    btn.textContent = 'ACTIVAR CÁMARA';
    gateEl.classList.remove('hidden');
    if (opts && opts.auto) startWithCamera(game);
  }

  async function startWithCamera(game) {
    const kind = GATE_KIND[game];
    if (!kind) return;
    const btn = $('#btn-gate-start');
    const errEl = $('#gate-error');
    const stage = game === 'fruit-slash' ? $('#fruit-stage') : $('#space-stage');

    btn.disabled = true;
    btn.textContent = 'CARGANDO…';
    errEl.hidden = true;

    try {
      if (!window.CameraSys) throw new Error('Módulo de cámara no disponible.');
      await CameraSys.start(kind);
      CameraSys.mountPreview(stage);
      gateEl.classList.add('hidden');
      if (window.AudioSys) AudioSys.sfx.coin();

      if (game === 'fruit-slash') {
        FruitSlash.start({ onGameOver: handleGameOver, onLevelUp: handleLevelUp });
      } else {
        const hiScore = await fetchHiScore();
        SpaceNose.start({ onGameOver: handleGameOver, onLevelUp: handleLevelUp, hiScore });
      }
    } catch (err) {
      if (window.CameraSys) CameraSys.stop();
      errEl.textContent = (err && err.friendly)
        || (window.CameraSys ? CameraSys.describeError(err) : (err && err.message) || 'No se pudo activar la cámara.');
      errEl.hidden = false;
      btn.disabled = false;
      btn.textContent = 'ACTIVAR CÁMARA';
    }
  }

  function closeCurrentGame() {
    if (!currentGame) return;
    if (currentGame === 'fruit-slash') FruitSlash.stop();
    else if (currentGame === 'space-nose') SpaceNose.stop();
    // La cámara se APAGA al salir del juego (nunca se graba ni guarda nada)
    if (window.CameraSys) CameraSys.stop();
    overlays[currentGame].classList.add('hidden');
    currentGame = null;
    document.body.style.overflow = '';
    Ranking.refresh();
    Ranking.refreshRecords();
    if (window.Mascot) Mascot.say('menu', 'De vuelta al menú. ¿Otra partida?');
  }

  // ── Reacción de PIXEL al subir de nivel ─────────────────────────
  function handleLevelUp(stats) {
    if (window.Mascot) Mascot.cheer(stats.game, stats.level);
  }

  // ── Fin de partida: guardar puntaje y mostrar modal ─────────────
  async function handleGameOver(stats) {
    // La cámara se APAGA al terminar la partida (no se graba ni guarda nada)
    if (window.CameraSys) CameraSys.stop();

    const isFruit = stats.game === 'fruit-slash';
    $('#gameover-game').textContent = isFruit ? 'FRUIT SLASH' : 'SPACE NOSE';
    $('#gameover-score').textContent = Number(stats.score).toLocaleString('es-AR');
    $('#gameover-stat2-label').textContent = stats.label2 || (isFruit ? 'FRUTAS' : 'BAJAS');
    $('#gameover-stat2').textContent = stats.stat2 ?? (isFruit ? stats.fruits : stats.kills);
    $('#gameover-level-label').textContent = stats.label3 || 'NIVEL';
    $('#gameover-level').textContent = stats.stat3 ?? stats.level;

    const recordEl = $('#gameover-record');
    recordEl.classList.add('hidden');

    modal.classList.remove('hidden');
    if (window.Mascot) Mascot.say('gameover', 'Estoy guardando tu puntaje…', { typing: false });

    try {
      const result = await Api.submitScore({
        playerId: currentPlayer.id,
        game: stats.game,
        score: stats.score,
        level: stats.level,
      });
      if (result.isGlobalRecord) {
        recordEl.textContent = '¡NUEVO RÉCORD MUNDIAL!';
        recordEl.classList.remove('hidden');
        if (window.AudioSys) AudioSys.sfx.levelUp();
        if (window.Mascot) Mascot.gameOver('record', stats.score);
      } else if (result.isPersonalBest && stats.score > 0) {
        recordEl.textContent = '¡NUEVA MARCA PERSONAL!';
        recordEl.classList.remove('hidden');
        if (window.AudioSys) AudioSys.sfx.combo();
        if (window.Mascot) Mascot.gameOver('best', stats.score);
      } else if (stats.score >= 500) {
        if (window.Mascot) Mascot.gameOver('good', stats.score);
      } else {
        if (window.Mascot) Mascot.gameOver('lose', stats.score);
      }
      toast('PUNTAJE GUARDADO EN EL RANKING');
    } catch (err) {
      console.error(err);
      toast(err.message || 'NO SE PUDO GUARDAR EL PUNTAJE', true);
      if (window.Mascot) Mascot.gameOver('lose', stats.score);
    }

    Ranking.refresh();
    Ranking.refreshRecords();
  }

  // ── Registro ────────────────────────────────────────────────────
  function bindRegisterForm() {
    const form = $('#register-form');
    const errorEl = $('#register-error');
    const button = $('#btn-comenzar');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorEl.hidden = true;

      const nombre = $('#input-nombre').value.trim().replace(/\s+/g, ' ');

      if (nombre.length < 2) { errorEl.textContent = 'Ingresá tu nombre completo.'; errorEl.hidden = false; return; }

      button.disabled = true;
      const originalLabel = button.textContent;
      button.textContent = 'CARGANDO…';

      try {
        const { player } = await Api.registerPlayer(nombre);
        if (window.AudioSys) { AudioSys.unlock(); AudioSys.sfx.coin(); }
        enterPlatform(player);
        form.reset();
      } catch (err) {
        errorEl.textContent = err.message || 'No se pudo registrar. Probá de nuevo.';
        errorEl.hidden = false;
      } finally {
        button.disabled = false;
        button.textContent = originalLabel;
      }
    });
  }

  // ── Sonido global ───────────────────────────────────────────────
  function bindSoundButton() {
    const btn = $('#btn-sound');
    if (!btn) return;
    const syncState = () => btn.setAttribute('aria-pressed', String(AudioSys.isEnabled()));
    syncState();
    btn.addEventListener('click', () => {
      const on = AudioSys.toggle();
      syncState();
      if (on) AudioSys.sfx.button();
      toast(on ? 'SONIDO ACTIVADO' : 'SONIDO EN SILENCIO');
    });
  }

  // ── Botonera de los overlays y del modal ────────────────────────
  function gameApi() {
    if (currentGame === 'fruit-slash') return FruitSlash;
    if (currentGame === 'space-nose') return SpaceNose;
    return null;
  }

  function bindGameControls() {
    // Pausar / salir (botones con clases compartidas en cada overlay)
    $$('.game-overlay').forEach((overlay) => {
      overlay.querySelector('.btn-pause')?.addEventListener('click', () => {
        if (window.AudioSys) AudioSys.sfx.button();
        const api = gameApi();
        if (api) api.togglePause();
      });
      overlay.querySelector('.btn-quit')?.addEventListener('click', () => {
        if (window.AudioSys) AudioSys.sfx.button();
        closeCurrentGame();
      });
      overlay.querySelector('.btn-resume')?.addEventListener('click', () => {
        if (window.AudioSys) AudioSys.sfx.button();
        const api = gameApi();
        if (api) api.setPaused(false);
      });
      overlay.querySelector('.btn-quit-2')?.addEventListener('click', () => {
        if (window.AudioSys) AudioSys.sfx.button();
        closeCurrentGame();
      });
    });

    // Botones JUGAR de las tarjetas
    $$('[data-play]').forEach((btn) => {
      btn.addEventListener('click', () => openGame(btn.dataset.play));
    });

    // Modal de cámara: único botón ACTIVAR CÁMARA
    $('#btn-gate-start')?.addEventListener('click', () => {
      if (window.AudioSys) AudioSys.sfx.button();
      if (currentGame) startWithCamera(currentGame);
    });

    // Modal de Game Over — OTRA VEZ: re-activa la cámara y recalibra
    $('#btn-gameover-retry')?.addEventListener('click', () => {
      if (window.AudioSys) AudioSys.sfx.coin();
      const game = currentGame;
      modal.classList.add('hidden');
      if (!game) return;
      if (game === 'fruit-slash') { FruitSlash.stop(); promptGate(game, { auto: true }); }
      else if (game === 'space-nose') { SpaceNose.stop(); promptGate(game, { auto: true }); }
    });
    $('#btn-gameover-menu')?.addEventListener('click', () => {
      if (window.AudioSys) AudioSys.sfx.button();
      modal.classList.add('hidden');
      closeCurrentGame();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Cambiar de jugador (salir)
    $('#btn-cambiar-jugador')?.addEventListener('click', () => {
      if (window.AudioSys) AudioSys.sfx.button();
      modal.classList.add('hidden');
      closeCurrentGame();
      clearSession();
      currentPlayer = null;
      showRegister();
      toast('SESIÓN CERRADA · REGISTRÁ OTRO JUGADOR');
    });
  }

  // ── Mascota: consejos rotativos en el menú ──────────────────────
  function startMascotTips() {
    if (!window.Mascot) return;
    setInterval(() => {
      if (!screens.home || screens.home.classList.contains('hidden')) return;
      if (currentGame) return;
      if (!modal.classList.contains('hidden')) return;
      Mascot.tip();
    }, 13000);
  }

  // ── Arranque ────────────────────────────────────────────────────
  function init() {
    bindRegisterForm();
    bindSoundButton();
    bindGameControls();
    Ranking.init();

    if (window.Mascot) {
      Mascot.init();
      Mascot.greetRegister();
      startMascotTips();
    }

    const fruitOk = FruitSlash.init();
    const spaceOk = SpaceNose.init();
    if (!fruitOk || !spaceOk) console.error('No se pudieron inicializar los juegos (canvas faltante).');

    // Desbloquear audio en el primer gesto (política de autoplay)
    const unlock = () => { if (window.AudioSys) AudioSys.unlock(); };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('keydown', unlock, { once: true });

    // ¿Hay sesión guardada? → adentro directo
    const session = readSession();
    if (session) enterPlatform(session, { silent: true });
    else showRegister();
  }

  init();
})();
